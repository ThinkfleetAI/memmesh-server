import { apId } from '@activepieces/shared'
import crypto from 'crypto'
import { FastifyBaseLogger } from 'fastify'

import { repoFactory } from '../core/db/repo-factory'

import { LicenseKeyEntity, type LicenseKeyRow } from './license-key-entity'
import {
    licenseSigningService,
    type LicenseEnvironment,
    type LicenseTier,
} from './license-signing-service'
import { asTier } from './activation-grant'
import { platformLicenseStateService } from './platform-license-state-service'

const repo = repoFactory(LicenseKeyEntity)

const KEY_PREFIX = 'tflk_'
const KEY_BYTES = 24 // 24 bytes → 32-char base64url, prefixed → tflk_<32>

/** Plain hash, no salt. The key itself is high-entropy (24 bytes
 *  random) so unsalted SHA-256 is sufficient — we look the row up
 *  by hash directly, no per-row salt to manage. */
function hashKey(rawKey: string): string {
    return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex')
}

function generateRawKey(): { raw: string; preview: string; hash: string } {
    const random = crypto.randomBytes(KEY_BYTES).toString('base64url')
    const raw = `${KEY_PREFIX}${random}`
    return {
        raw,
        preview: raw.slice(0, 12),
        hash: hashKey(raw),
    }
}

export type IssueLicenseKeyParams = {
    platformId: string
    customerId: string
    planTier: LicenseTier
    environment: LicenseEnvironment
    memoryCap: number
    features: string[]
    hostBinding?: string | null
    expiresAt?: string | null
    label?: string | null
    /** Lago subscription external_id when the key is issued from a Lago
     *  subscription lifecycle event (webhook-driven). Lets the renewal sweep
     *  extend expiresAt on `subscription.subscription_billing` and revoke on
     *  `subscription.terminated`. Null for legacy super-admin issuance. */
    lagoSubscriptionId?: string | null
}

export type IssueLicenseKeyResult = {
    /** Raw token — only returned ONCE at issuance time. We store
     *  the hash; the customer must save the raw value themselves. */
    rawKey: string
    row: LicenseKeyRow
}

/**
 * Order the tiers, so "is this an upgrade" is a comparison rather than a guess.
 *
 * Only used to decide whether a refresh may raise what a key grants. An
 * unrecognised tier ranks lowest, which means it can never be treated as an
 * upgrade — the same direction every other unknown in this file takes.
 */
function tierRank(tier: string): number {
    switch (tier) {
        case 'enterprise': return 4
        case 'team': return 3
        case 'pro': return 2
        case 'free': return 1
        default: return 0
    }
}

export const licenseKeyService = (log: FastifyBaseLogger) => ({
    /** Issue a fresh long-lived license key. Returns the raw token
     *  exactly once; subsequent reads only see the hash + preview. */
    async issue(params: IssueLicenseKeyParams): Promise<IssueLicenseKeyResult> {
        const { raw, preview, hash } = generateRawKey()
        const row: LicenseKeyRow = {
            id: apId(),
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            platformId: params.platformId,
            customerId: params.customerId,
            keyHash: hash,
            keyPreview: preview,
            planTier: params.planTier,
            environment: params.environment,
            memoryCap: String(params.memoryCap),
            features: params.features,
            hostBinding: params.hostBinding ?? null,
            expiresAt: params.expiresAt ?? null,
            revokedAt: null,
            lastUsedAt: null,
            label: params.label ?? null,
            lagoSubscriptionId: params.lagoSubscriptionId ?? null,
        }
        await repo().save(row)
        return { rawKey: raw, row }
    },

    /** Look up keys tied to a Lago subscription (used by webhook handlers
     *  for renewal-extend and termination-revoke). */
    async findByLagoSubscription(
        lagoSubscriptionId: string,
    ): Promise<LicenseKeyRow[]> {
        return repo().find({ where: { lagoSubscriptionId } })
    },

    /** Atomic extend: set expiresAt to newExpiresAt for every active key tied
     *  to this Lago subscription. Returns the number of keys extended.
     *  Called by the Lago `subscription.subscription_billing` webhook handler
     *  on yearly anniversary. */
    async extendExpiryByLagoSubscription(
        lagoSubscriptionId: string,
        newExpiresAt: string,
    ): Promise<number> {
        const rows = await this.findByLagoSubscription(lagoSubscriptionId)
        const active = rows.filter((r) => !r.revokedAt)
        for (const r of active) {
            await repo().update({ id: r.id }, { expiresAt: newExpiresAt })
        }
        return active.length
    },

    /** Atomic revoke: mark all keys tied to this Lago subscription as revoked.
     *  Idempotent: already-revoked rows are unchanged. Called by the Lago
     *  `subscription.terminated` webhook handler. */
    async revokeByLagoSubscription(
        lagoSubscriptionId: string,
    ): Promise<number> {
        const rows = await this.findByLagoSubscription(lagoSubscriptionId)
        const active = rows.filter((r) => !r.revokedAt)
        const now = new Date().toISOString()
        for (const r of active) {
            await repo().update({ id: r.id }, { revokedAt: now })
        }
        return active.length
    },

    /** Look up a key by its raw value (validate-key flow). Touches
     *  lastUsedAt so the admin UI can show "last used 3h ago". */
    async findByRawKey(rawKey: string): Promise<LicenseKeyRow | null> {
        const hash = hashKey(rawKey)
        const row = await repo().findOne({ where: { keyHash: hash } })
        if (!row) return null
        if (row.revokedAt) return row // caller checks + 401s
        await repo().update({ id: row.id }, { lastUsedAt: new Date().toISOString() })
        return row
    },

    async list(platformId: string, customerId: string): Promise<LicenseKeyRow[]> {
        return repo().find({
            where: { platformId, customerId },
            order: { created: 'DESC' },
        })
    },

    async revoke(id: string): Promise<boolean> {
        const result = await repo().update(
            { id, revokedAt: undefined },
            { revokedAt: new Date().toISOString() },
        )
        return (result.affected ?? 0) > 0
    },

    /** Exchange a raw license key for a short-lived engine JWT. The
     *  engine calls this at startup and every ~30 min thereafter. */
    async validateAndIssueToken(rawKey: string): Promise<{
        token: string
        row: LicenseKeyRow
    } | null> {
        const row = await this.findByRawKey(rawKey)
        if (!row) return null
        if (row.revokedAt) return null
        if (row.expiresAt && new Date(row.expiresAt) < new Date()) return null

        const memoryCapNum = Number(row.memoryCap)
        const token = await licenseSigningService.issue({
            customerId: row.customerId,
            planTier: row.planTier,
            memoryCap: Number.isFinite(memoryCapNum) ? memoryCapNum : Number.MAX_SAFE_INTEGER,
            features: row.features,
            environment: row.environment,
            hostBinding: row.hostBinding,
            jti: row.id,
        })
        return { token, row }
    },

    /** Refresh an existing JWT by re-issuing one with the latest
     *  claims from the license_key row. The engine calls this with
     *  its current token; we look up the row by jti, build fresh
     *  claims, sign. Cheaper than running the customer through
     *  validate-key again. */
    async refresh(jti: string): Promise<string | null> {
        const row = await repo().findOne({ where: { id: jti } })
        if (!row || row.revokedAt) return null
        if (row.expiresAt && new Date(row.expiresAt) < new Date()) return null

        // What the platform is entitled to NOW, not what it was entitled to
        // when the key was minted.
        //
        // This is the phone-home. An engine refreshes on a timer, and until now
        // that call faithfully re-signed the frozen row — so an upgrade in
        // billing never reached an already-activated install, and the only way
        // to get a new tier was to mint and redeem another code. A customer who
        // upgrades and sees no change reasonably concludes the product is
        // broken.
        //
        // `platform_license_state` is the same source `/codes` reads and the
        // hourly reconciler keeps current from Lago, so this makes an upgrade
        // land on its own within one refresh interval.
        const state = await platformLicenseStateService(log).get(row.platformId)
        const entitled = asTier(state?.planTier)

        // UPGRADES ONLY, deliberately. A refresh that could also downgrade
        // would turn a transient billing read — Lago unreachable, a
        // mid-cycle blip, the reconciler's own fallback path — into an
        // immediate loss of features for someone who is still paying. Losing
        // entitlement is what revocation and expiry are for, and both are
        // explicit and already checked above.
        const useState = entitled != null && tierRank(entitled) > tierRank(row.planTier)
        const planTier = useState ? entitled : row.planTier
        const stateCap = state != null ? Number(state.memoryCap) : Number.NaN
        const rowCap = Number(row.memoryCap)
        const memoryCap = useState && Number.isFinite(stateCap)
            ? stateCap
            : (Number.isFinite(rowCap) ? rowCap : Number.MAX_SAFE_INTEGER)
        const features = useState ? (state?.features ?? row.features) : row.features

        if (useState) {
            log.info(
                { platformId: row.platformId, from: row.planTier, to: planTier },
                'license refresh: upgrading to current entitlement',
            )
        }

        return await licenseSigningService.issue({
            customerId: row.customerId,
            planTier,
            memoryCap,
            features,
            environment: row.environment,
            hostBinding: row.hostBinding,
            jti: row.id,
        })
    },
})
