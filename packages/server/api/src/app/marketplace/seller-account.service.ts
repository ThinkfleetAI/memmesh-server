import { WorkerSystemProp } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    apId,
    ErrorCode,
    isNil,
    SellerAccount,
    SellerAccountStatus,
    SellerAccountStatusResponse,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import Stripe from 'stripe'
import { repoFactory } from '../core/db/repo-factory'
import { floByteStripeService } from '../flobyte/billing/stripe.service'
import { system } from '../helper/system/system'
import { SellerAccountEntity } from './marketplace-entity'

export const sellerAccountRepository = repoFactory<SellerAccount>(SellerAccountEntity)

const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL)

/** Where Stripe sends the seller back after (or during) onboarding. */
const returnUrl = `${frontendUrl}/agent-memory/sell?onboarding=complete`
const refreshUrl = `${frontendUrl}/agent-memory/sell?onboarding=refresh`

function statusFor(account: Pick<SellerAccount, 'payoutsEnabled' | 'detailsSubmitted'>): SellerAccountStatus {
    if (account.payoutsEnabled) return SellerAccountStatus.ACTIVE
    if (account.detailsSubmitted) return SellerAccountStatus.RESTRICTED
    return SellerAccountStatus.ONBOARDING
}

function stripeOrThrow(log: FastifyBaseLogger): Stripe {
    const stripe = floByteStripeService(log).getStripe()
    if (isNil(stripe)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Stripe is not configured; marketplace payouts are unavailable.' },
        })
    }
    return stripe
}

/**
 * Seller wallets, on Stripe Connect **Express** (runbook §13.5, MR-14).
 *
 * Express means Stripe owns onboarding, KYC/identity, bank details and the
 * payouts dashboard — we never see or store any of it. We hold the account id
 * and a cached copy of Stripe's capability flags, refreshed by the
 * `account.updated` webhook. Those flags are a CACHE: `canReceivePayouts` is
 * only ever as true as Stripe last told us it was.
 *
 * Money model is "separate charges and transfers": the buyer pays MemMesh (via
 * the existing Lago→Stripe path), and MemMesh later transfers each seller's cut
 * to their connected account. We do NOT use destination charges — a buyer's
 * invoice can span many brains from many sellers plus platform fees, and that
 * doesn't map onto a single destination.
 */
export const sellerAccountService = (log: FastifyBaseLogger) => ({
    async getByProjectId(projectId: string): Promise<SellerAccount | null> {
        return sellerAccountRepository().findOneBy({ projectId })
    },

    async getByStripeAccountId(stripeAccountId: string): Promise<SellerAccount | null> {
        return sellerAccountRepository().findOneBy({ stripeAccountId })
    },

    /**
     * Create the Connect account if the project doesn't have one, then hand back
     * a fresh Stripe-hosted onboarding link. Account links are single-use and
     * short-lived, so we mint a new one on every call rather than storing it.
     */
    async startOnboarding({ projectId, email }: { projectId: string, email?: string }): Promise<SellerAccountStatusResponse> {
        const stripe = stripeOrThrow(log)
        let account = await sellerAccountService(log).getByProjectId(projectId)

        if (isNil(account)) {
            const created = await stripe.accounts.create({
                type: 'express',
                email,
                metadata: { projectId },
                capabilities: {
                    transfers: { requested: true },
                },
                // The seller is paid out; they never charge cards themselves.
                business_type: undefined,
            })
            account = await sellerAccountRepository().save({
                id: apId(),
                projectId,
                stripeAccountId: created.id,
                status: SellerAccountStatus.ONBOARDING,
                chargesEnabled: created.charges_enabled ?? false,
                payoutsEnabled: created.payouts_enabled ?? false,
                detailsSubmitted: created.details_submitted ?? false,
                country: created.country ?? null,
                pendingBalanceCents: 0,
                lifetimePaidCents: 0,
            })
            log.info({ projectId, stripeAccountId: created.id }, 'Created Stripe Connect Express account for seller')
        }

        const link = await stripe.accountLinks.create({
            account: account.stripeAccountId,
            refresh_url: refreshUrl,
            return_url: returnUrl,
            type: 'account_onboarding',
        })

        return {
            account,
            canReceivePayouts: account.payoutsEnabled,
            onboardingUrl: link.url,
        }
    },

    /** Current status, with a fresh onboarding link only if onboarding isn't done. */
    async getStatus(projectId: string): Promise<SellerAccountStatusResponse> {
        const account = await sellerAccountService(log).getByProjectId(projectId)
        if (isNil(account)) {
            return { account: null, canReceivePayouts: false, onboardingUrl: null }
        }
        if (account.payoutsEnabled) {
            return { account, canReceivePayouts: true, onboardingUrl: null }
        }
        const stripe = stripeOrThrow(log)
        const link = await stripe.accountLinks.create({
            account: account.stripeAccountId,
            refresh_url: refreshUrl,
            return_url: returnUrl,
            type: 'account_onboarding',
        })
        return { account, canReceivePayouts: false, onboardingUrl: link.url }
    },

    /** A link into the seller's Stripe Express dashboard (payouts, bank details). */
    async createDashboardLink(projectId: string): Promise<string> {
        const account = await sellerAccountService(log).getByProjectId(projectId)
        if (isNil(account)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'seller_account', entityId: projectId },
            })
        }
        const stripe = stripeOrThrow(log)
        const link = await stripe.accounts.createLoginLink(account.stripeAccountId)
        return link.url
    },

    /**
     * Sync Stripe's capability flags into our cache. Driven by the
     * `account.updated` Connect webhook — this is how a seller who finishes
     * onboarding becomes payable without anyone polling.
     */
    async syncFromStripe(stripeAccount: Stripe.Account): Promise<void> {
        const existing = await sellerAccountService(log).getByStripeAccountId(stripeAccount.id)
        if (isNil(existing)) {
            log.warn({ stripeAccountId: stripeAccount.id }, 'account.updated for an unknown seller account; ignoring')
            return
        }
        const flags = {
            chargesEnabled: stripeAccount.charges_enabled ?? false,
            payoutsEnabled: stripeAccount.payouts_enabled ?? false,
            detailsSubmitted: stripeAccount.details_submitted ?? false,
            country: stripeAccount.country ?? null,
        }
        await sellerAccountRepository().update(
            { id: existing.id },
            { ...flags, status: statusFor(flags) },
        )
        log.info({ stripeAccountId: stripeAccount.id, ...flags }, 'Synced seller account from Stripe')
    },

    /**
     * Move `netCents` to the seller's connected account.
     *
     * `idempotencyKey` is the payout id, so a retried settlement can never send
     * the same money twice — Stripe dedupes on it server-side. This is the one
     * place in the codebase where a duplicate request is genuinely expensive.
     */
    async transfer(args: {
        stripeAccountId: string
        netCents: number
        currency: string
        idempotencyKey: string
        description: string
    }): Promise<string> {
        const stripe = stripeOrThrow(log)
        const transfer = await stripe.transfers.create(
            {
                amount: args.netCents,
                currency: args.currency,
                destination: args.stripeAccountId,
                description: args.description,
            },
            { idempotencyKey: args.idempotencyKey },
        )
        return transfer.id
    },
})
