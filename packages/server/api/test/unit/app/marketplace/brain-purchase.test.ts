import {
    ActivepiecesError,
    BRAIN_PURCHASE_CHECKOUT_TYPE,
    BrainPricingModel,
    BrainStatus,
    BrainVisibility,
    ErrorCode,
} from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Self-serve brain purchase (MR-14b).
 *
 * The rules that matter:
 *   - Access is granted by the WEBHOOK, never optimistically at checkout — a
 *     buyer gets in exactly when Stripe says they're good for it.
 *   - Entitlement is OUR record (an active brain_subscription), checked before
 *     Lago. It's on the hot path of every tools/call, and a billing-provider
 *     outage must not lock a paying buyer out of a brain they already bought.
 *   - A Lago entitlement still works as a fallback (the enterprise/CSM path).
 */

const h = vi.hoisted(() => ({
    subFindOneBy: vi.fn(),
    subSave: vi.fn(),
    subUpdate: vi.fn(),
    brainFindOneBy: vi.fn(),
    getPlatformId: vi.fn(),
    assertEntitledCode: vi.fn(),
    assertEntitled: vi.fn(),
    getSellerByProjectId: vi.fn(),
}))

// One repoFactory mock serves both services; each passes its own entity, and we
// key off which one to return the right fake repo.
vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: (entity: { name?: string }) => (): Record<string, unknown> => {
        if (entity?.name === 'brain_subscription') {
            return { findOneBy: h.subFindOneBy, save: h.subSave, update: h.subUpdate, findBy: vi.fn() }
        }
        return { findOneBy: h.brainFindOneBy, update: vi.fn(), createQueryBuilder: () => ({}) }
    },
}))
vi.mock('../../../../src/app/brain/brain-entity', () => ({ BrainEntity: { name: 'brain' } }))
vi.mock('../../../../src/app/marketplace/brain-usage-entity', () => ({
    BrainSubscriptionEntity: { name: 'brain_subscription' },
    BrainCallLedgerEntity: { name: 'brain_call_ledger' },
}))
vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: { getPlatformId: h.getPlatformId },
}))
vi.mock('../../../../src/app/chatbot/agent-memory/billing/memory-quota.service', () => ({
    memoryQuotaService: () => ({
        assertEntitledCode: h.assertEntitledCode,
        assertEntitled: h.assertEntitled,
    }),
}))
vi.mock('../../../../src/app/marketplace/seller-account.service', () => ({
    sellerAccountService: () => ({ getByProjectId: h.getSellerByProjectId }),
}))
vi.mock('../../../../src/app/flobyte/billing/stripe.service', () => ({
    floByteStripeService: () => ({ getStripe: () => null }),
}))
vi.mock('../../../../src/app/flobyte/billing/billing.service', () => ({
    floBytePlanRepo: () => ({ findOneBy: async () => ({ stripeCustomerId: 'cus_1' }) }),
}))
vi.mock('../../../../src/app/helper/pagination/build-paginator', () => ({
    buildPaginator: (): Record<string, unknown> => ({ paginate: async () => ({ data: [], cursor: {} }) }),
}))
vi.mock('../../../../src/app/helper/pagination/pagination-utils', () => ({
    paginationHelper: {
        decodeCursor: (): Record<string, unknown> => ({}),
        createPage: (data: unknown): unknown => ({ data }),
    },
}))

import { brainService } from '../../../../src/app/brain/brain-service'
import { brainPurchaseMetadata, brainPurchaseService } from '../../../../src/app/marketplace/brain-purchase.service'

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never

const PAID_BRAIN = {
    id: 'b1',
    projectId: 'proj-seller',
    externalId: 'sec-edgar-financials',
    name: 'SEC EDGAR',
    domain: 'finance',
    brainInterface: 'v1',
    version: '1.0.0',
    visibility: BrainVisibility.PUBLIC,
    status: BrainStatus.PUBLISHED,
    rightsAttested: true,
    card: { provenance: [{ source: 'SEC', license: 'public-domain' }] },
    pricingModel: BrainPricingModel.METERED,
    pricePerCallMicros: 2000,
    monthlyPriceCents: null,
    created: '',
    updated: '',
}

beforeEach(() => {
    vi.clearAllMocks()
    h.getPlatformId.mockResolvedValue('plat-seller')
    h.assertEntitledCode.mockResolvedValue(undefined)
    // Default: the buyer's plan carries the hosted Mesh Router.
    h.assertEntitled.mockResolvedValue(undefined)
    h.brainFindOneBy.mockResolvedValue(PAID_BRAIN)
    h.subFindOneBy.mockResolvedValue(null)
    h.subSave.mockImplementation(async (row: unknown) => row)
})

describe('access gate: purchase beats Lago', () => {
    it('lets a buyer with an active purchase in WITHOUT consulting Lago', async () => {
        h.subFindOneBy.mockResolvedValue({ id: 's1', brainId: 'b1', buyerProjectId: 'proj-buyer', active: true })

        await brainService(log).resolveForConsumption({
            brainId: 'b1',
            callerProjectId: 'proj-buyer',
            callerPlatformId: 'plat-buyer',
        })

        // The whole point: a Stripe/Lago outage must not lock out a paying buyer.
        expect(h.assertEntitledCode).not.toHaveBeenCalled()
    })

    it('falls back to the Lago entitlement when there is no purchase (CSM path)', async () => {
        h.subFindOneBy.mockResolvedValue(null)

        await brainService(log).resolveForConsumption({
            brainId: 'b1',
            callerProjectId: 'proj-buyer',
            callerPlatformId: 'plat-buyer',
        })

        expect(h.assertEntitledCode).toHaveBeenCalledWith('plat-buyer', 'memory.brain.sec-edgar-financials')
    })

    it('does not honour a CANCELLED purchase', async () => {
        h.subFindOneBy.mockResolvedValue({ id: 's1', active: false })
        h.assertEntitledCode.mockRejectedValue(new ActivepiecesError({
            code: ErrorCode.FEATURE_DISABLED,
            params: { message: 'not on your plan' },
        }))

        await expect(
            brainService(log).resolveForConsumption({
                brainId: 'b1',
                callerProjectId: 'proj-buyer',
                callerPlatformId: 'plat-buyer',
            }),
        ).rejects.toThrow()
    })
})

describe('checkout', () => {
    /**
     * A Free-tier buyer can buy a brain.
     *
     * Purchasing is a transaction with the SELLER — what the buyer gets is
     * governed by those terms, not by which MemMesh plan they're on.
     * `memory.mesh_router` gates running your OWN Router over your OWN memory,
     * which is a different product. Gating purchase on it would mean a buyer who
     * paid a seller in full still couldn't use what they bought.
     */
    it('lets a buyer with NO MemMesh subscription features purchase a brain', async () => {
        h.assertEntitled.mockRejectedValue(new ActivepiecesError({
            code: ErrorCode.FEATURE_DISABLED,
            params: { message: 'mesh_router not on your plan' },
        }))

        // Stripe is stubbed out in this suite, so checkout gets as far as needing
        // it — the point is that it is NOT rejected on a subscription feature.
        await expect(
            brainPurchaseService(log).createCheckout({
                brainId: 'b1', buyerProjectId: 'proj-buyer', buyerPlatformId: 'plat-buyer',
            }),
        ).rejects.toMatchObject({
            error: { code: ErrorCode.VALIDATION },   // "Stripe is not configured", not FEATURE_DISABLED
        })
    })

    it('short-circuits for a FREE brain — nothing to buy', async () => {
        h.brainFindOneBy.mockResolvedValue({ ...PAID_BRAIN, pricingModel: BrainPricingModel.FREE })

        const res = await brainPurchaseService(log).createCheckout({
            brainId: 'b1', buyerProjectId: 'proj-buyer', buyerPlatformId: 'plat-buyer',
        })

        expect(res).toEqual({ checkoutUrl: null, alreadyEntitled: true })
    })

    it('short-circuits when the buyer already owns it — no double charge', async () => {
        h.subFindOneBy.mockResolvedValue({ id: 's1', active: true })

        const res = await brainPurchaseService(log).createCheckout({
            brainId: 'b1', buyerProjectId: 'proj-buyer', buyerPlatformId: 'plat-buyer',
        })

        expect(res).toEqual({ checkoutUrl: null, alreadyEntitled: true })
    })

    it('short-circuits for the OWNER — you don\'t buy your own brain back', async () => {
        const res = await brainPurchaseService(log).createCheckout({
            brainId: 'b1', buyerProjectId: 'proj-seller', buyerPlatformId: 'plat-seller',
        })

        expect(res).toEqual({ checkoutUrl: null, alreadyEntitled: true })
    })
})

describe('grantAccess (the webhook path)', () => {
    it('creates an active subscription for a first-time buyer', async () => {
        h.subFindOneBy.mockResolvedValue(null)

        await brainPurchaseService(log).grantAccess({
            brainId: 'b1',
            sellerProjectId: 'proj-seller',
            buyerProjectId: 'proj-buyer',
            stripeSubscriptionId: 'sub_123',
        })

        expect(h.subSave).toHaveBeenCalledWith(expect.objectContaining({
            brainId: 'b1',
            buyerProjectId: 'proj-buyer',
            active: true,
            stripeSubscriptionId: 'sub_123',
        }))
    })

    it('REACTIVATES a previously cancelled subscription rather than colliding', async () => {
        // The unique index on (brainId, buyerProjectId) means a naive insert
        // would throw for a returning buyer.
        h.subFindOneBy.mockResolvedValue({ id: 's1', active: false, stripeSubscriptionId: null })

        await brainPurchaseService(log).grantAccess({
            brainId: 'b1',
            sellerProjectId: 'proj-seller',
            buyerProjectId: 'proj-buyer',
            stripeSubscriptionId: 'sub_new',
        })

        expect(h.subSave).not.toHaveBeenCalled()
        expect(h.subUpdate).toHaveBeenCalledWith(
            { id: 's1' },
            expect.objectContaining({ active: true, canceledAt: null, stripeSubscriptionId: 'sub_new' }),
        )
    })

    it('revokes on subscription.deleted', async () => {
        h.subFindOneBy.mockResolvedValue({ id: 's1', brainId: 'b1', buyerProjectId: 'proj-buyer' })

        await brainPurchaseService(log).revokeByStripeSubscriptionId('sub_123')

        expect(h.subUpdate).toHaveBeenCalledWith(
            { id: 's1' },
            expect.objectContaining({ active: false }),
        )
    })

    it('ignores subscription.deleted for an unknown subscription', async () => {
        h.subFindOneBy.mockResolvedValue(null)
        await brainPurchaseService(log).revokeByStripeSubscriptionId('sub_unknown')
        expect(h.subUpdate).not.toHaveBeenCalled()
    })
})

describe('brainPurchaseMetadata', () => {
    it('recognises our checkout sessions', () => {
        expect(brainPurchaseMetadata({
            type: BRAIN_PURCHASE_CHECKOUT_TYPE,
            brainId: 'b1',
            buyerProjectId: 'proj-buyer',
            sellerProjectId: 'proj-seller',
        })).toEqual({ brainId: 'b1', buyerProjectId: 'proj-buyer', sellerProjectId: 'proj-seller' })
    })

    // A platform-plan subscription has no `type` — it must NOT be mistaken for a
    // brain purchase, or the webhook would corrupt the buyer's actual plan.
    it('ignores a platform-plan subscription', () => {
        expect(brainPurchaseMetadata({ platformId: 'plat-1' })).toBeNull()
        expect(brainPurchaseMetadata(null)).toBeNull()
        expect(brainPurchaseMetadata({ type: 'ai-credit-payment' })).toBeNull()
    })

    it('ignores a malformed brain-purchase payload', () => {
        expect(brainPurchaseMetadata({ type: BRAIN_PURCHASE_CHECKOUT_TYPE, brainId: 'b1' })).toBeNull()
    })
})
