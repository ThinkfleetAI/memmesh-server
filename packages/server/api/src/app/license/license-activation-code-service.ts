import { apId } from '@activepieces/shared'
import crypto from 'crypto'
import { FastifyBaseLogger } from 'fastify'

import { repoFactory } from '../core/db/repo-factory'

import {
    LicenseActivationCodeEntity,
    type LicenseActivationCodeRow,
} from './license-activation-code-entity'
import { licenseKeyService } from './license-key-service'
import type {
    LicenseEnvironment,
    LicenseTier,
} from './license-signing-service'

const repo = repoFactory(LicenseActivationCodeEntity)

/** Default TTL for an activation code — short on purpose. Long enough
 *  for the user to copy-paste into a terminal; not long enough for a
 *  leaked code to remain useful. */
const DEFAULT_TTL_MINUTES = 10

/** Base32 alphabet excluding visually-confusable characters (0/O, 1/I).
 *  Same set as Authy / standard TOTP recovery codes. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Format: 12 chars total in 3 groups of 4, separated by hyphens.
 *  60 bits of entropy (~1.15e18 possibilities); collision over the
 *  lifetime of the table is astronomically unlikely. */
function generateCode(): string {
    const bytes = crypto.randomBytes(8)
    const chars: string[] = []
    let buf = 0n
    for (const b of bytes) buf = (buf << 8n) | BigInt(b)
    for (let i = 0; i < 12; i++) {
        chars.push(ALPHABET[Number(buf & 31n)])
        buf >>= 5n
    }
    return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`
}

/** Accept any case + ignore non-alphabet noise the user might paste
 *  (spaces, extra hyphens). Returns the canonical form. */
function normalizeCode(input: string): string {
    const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (cleaned.length !== 12) return input.toUpperCase()
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}-${cleaned.slice(8, 12)}`
}

export type MintActivationCodeParams = {
    platformId: string
    userId: string
    intendedPlanTier?: LicenseTier
    intendedEnvironment?: LicenseEnvironment
    intendedMemoryCap?: number
    intendedFeatures?: string[]
    intendedLabel?: string | null
    ttlMinutes?: number
}

export type MintActivationCodeResult = {
    /** Raw code, displayed once. The DB stores this verbatim (no hash)
     *  because it's short-lived and single-use — defense-in-depth is
     *  the TTL + the usedAt marker, not credential secrecy. */
    code: string
    row: LicenseActivationCodeRow
}

export type RedeemActivationCodeParams = {
    code: string
    deviceFingerprint: string
    deviceName?: string | null
}

export type RedeemActivationCodeResult = {
    rawKey: string
    licenseKeyId: string
    planTier: LicenseTier
    environment: LicenseEnvironment
    memoryCap: number
    features: string[]
}

export const licenseActivationCodeService = (log: FastifyBaseLogger) => ({
    /** Mint a one-time activation code. Caller (the controller) is
     *  responsible for authn; this service trusts the userId. */
    async mint(params: MintActivationCodeParams): Promise<MintActivationCodeResult> {
        const ttl = Math.max(1, Math.min(params.ttlMinutes ?? DEFAULT_TTL_MINUTES, 60))
        const now = Date.now()
        const row: LicenseActivationCodeRow = {
            id: apId(),
            created: new Date(now).toISOString(),
            updated: new Date(now).toISOString(),
            code: generateCode(),
            platformId: params.platformId,
            userId: params.userId,
            intendedPlanTier: params.intendedPlanTier ?? 'free',
            intendedEnvironment: params.intendedEnvironment ?? 'desktop',
            intendedMemoryCap: String(params.intendedMemoryCap ?? 500),
            intendedFeatures: params.intendedFeatures ?? [],
            intendedLabel: params.intendedLabel ?? null,
            expiresAt: new Date(now + ttl * 60_000).toISOString(),
            usedAt: null,
            usedByFingerprint: null,
            usedByLicenseKeyId: null,
        }
        await repo().save(row)
        return { code: row.code, row }
    },

    /** Redeem the code + bind a device. Public endpoint — anyone with
     *  the code value can call. That's the point: the engine doesn't
     *  carry user auth, just the code.
     *
     *  Returns null if the code is invalid, expired, or already used.
     *  Returns the raw license key on success — the engine writes it
     *  to its config and uses it as its long-lived credential. */
    async redeem(
        params: RedeemActivationCodeParams,
    ): Promise<RedeemActivationCodeResult | null> {
        const canonical = normalizeCode(params.code)
        const found = await repo().findOneBy({ code: canonical })
        if (!found) {
            log.warn({ codeAttempted: canonical }, 'license activation: unknown code')
            return null
        }
        if (found.usedAt) {
            log.warn({ codeId: found.id }, 'license activation: code already used')
            return null
        }
        if (new Date(found.expiresAt).getTime() < Date.now()) {
            log.warn({ codeId: found.id, expiresAt: found.expiresAt }, 'license activation: code expired')
            return null
        }

        // Mint the long-lived license_key with the intended claims.
        // customerId on the key = userId; lets `GET /admin/keys?
        // customerId=<user>` list this user's devices.
        const issued = await licenseKeyService(log).issue({
            platformId: found.platformId,
            customerId: found.userId,
            planTier: found.intendedPlanTier,
            environment: found.intendedEnvironment,
            memoryCap: Number(found.intendedMemoryCap),
            features: found.intendedFeatures,
            hostBinding: params.deviceFingerprint,
            expiresAt: null,
            label: params.deviceName ?? found.intendedLabel ?? null,
        })

        // Mark the activation code as used. Race: two near-simultaneous
        // redeems would both pass the "usedAt is null" check above.
        // The UPDATE here is conditional on usedAt IS NULL — the loser
        // sees rowsAffected=0 and we tear down its license_key to
        // avoid leaving an orphaned record.
        const updateResult = await repo().createQueryBuilder()
            .update()
            .set({
                usedAt: new Date().toISOString(),
                usedByFingerprint: params.deviceFingerprint,
                usedByLicenseKeyId: issued.row.id,
            })
            .where('id = :id AND "usedAt" IS NULL', { id: found.id })
            .execute()
        if (!updateResult.affected || updateResult.affected === 0) {
            log.warn({ codeId: found.id }, 'license activation: lost race, rolling back license_key')
            await licenseKeyService(log).revoke(issued.row.id).catch(() => undefined)
            return null
        }

        return {
            rawKey: issued.rawKey,
            licenseKeyId: issued.row.id,
            planTier: issued.row.planTier,
            environment: issued.row.environment,
            memoryCap: Number(issued.row.memoryCap),
            features: issued.row.features,
        }
    },

    /** List the caller's active (unused, unexpired) activation codes —
     *  useful for the UI to remember "I have a code waiting somewhere". */
    async listActive(params: { platformId: string; userId: string }): Promise<LicenseActivationCodeRow[]> {
        const rows = await repo().findBy({
            platformId: params.platformId,
            userId: params.userId,
        })
        const now = Date.now()
        return rows
            .filter((r) => !r.usedAt && new Date(r.expiresAt).getTime() > now)
            .sort((a, b) => b.created.localeCompare(a.created))
    },
})
