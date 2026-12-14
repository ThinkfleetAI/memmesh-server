/*
 * MemMesh commercial licensing & entitlement enforcement.
 * Licensed under the Elastic License 2.0 (see licenses/ELASTIC-LICENSE-2.0.txt and LICENSING.md).
 * Copyright ThinkFleet. Source-available, not MIT.
 */
import { decodeJwt, importPKCS8, SignJWT } from 'jose'
import dayjs from 'dayjs'

/**
 * Phase 7a — Ed25519 JWT issuance for engine licenses.
 *
 * The engine's embedded public key (in the Rust crate
 * `memory-license::LICENSE_PUBLIC_KEY_PEM`) verifies tokens signed
 * here. Private key lives in MEMORY_LICENSE_SIGNING_KEY (PEM,
 * Ed25519 PKCS#8) — in production injected via secret manager. In
 * dev, the same key pair embedded in the Rust crate's tests is fine.
 *
 * We use `jose` (not `jsonwebtoken`) because `jsonwebtoken@9` does
 * not actually support EdDSA at runtime despite the type signature
 * suggesting otherwise — its SUPPORTED_ALGS list explicitly excludes
 * EdDSA. `jose` is the standard Node JWT lib with real Ed25519
 * support.
 *
 * Token lifetime is a policy, not a constant, because two deployments
 * want opposite things from the same claim.
 *
 * `exp` is how long an engine survives WITHOUT reaching us; `refresh_at`
 * is how often a reachable one checks in. They are independent dials, and
 * the engine's 7-day grace window sits on top of both.
 *
 * Connected installs get 24h. A 1h token meant refreshing every 30 minutes
 * — 48 calls per install per day — to buy a revocation window nobody was
 * using. At 24h the engine checks in twice a day and a revocation still
 * lands within ~12h, which is well inside any subscription cycle. Note the
 * offline tolerance barely moves either way: the 7-day grace dominates, so
 * 1h and 24h differ by about a day of survival, not by a week.
 *
 * `self_host_saas` gets a contract-length token instead. Those deployments
 * may be air-gapped and unable to refresh at all, and on the connected
 * default they would silently drop to free tier about eight days in — an
 * expiry they cannot see coming and cannot fix without network access.
 * Renewal there is a deliberate file drop, which is also how the commercial
 * renewal gets enforced.
 */

export type LicenseTier = 'free' | 'pro' | 'team' | 'enterprise'
export type LicenseEnvironment = 'desktop' | 'self_host_saas' | 'thinkfleet_saas'

export type LicenseClaims = {
    customer_id: string
    plan_tier: LicenseTier
    /** Engine accepts memoryCap as a plain number; u64::MAX (~9.2e18)
     *  is the unlimited sentinel. We use a JS number which is safe up
     *  to 2^53 — sufficient for realistic caps. */
    memory_cap: number
    features: string[]
    environment: LicenseEnvironment
    host_binding?: string
    exp: number
    iat: number
    refresh_at: number
    jti?: string
}

const CONNECTED_TOKEN_LIFETIME_SECS = 24 * 60 * 60 // 1 day
const SELF_HOST_TOKEN_LIFETIME_SECS = 365 * 24 * 60 * 60 // contract length
const MIN_REFRESH_INTERVAL_SECS = 30 * 60 // floor, so a short token cannot spin
const MAX_REFRESH_INTERVAL_SECS = 24 * 60 * 60 // ceiling, so a long token still checks in

/** Lifetime for an environment. An explicit `lifetimeSecs` still wins —
 *  a shorter one is how a Team/Enterprise customer buys a faster
 *  revocation answer for their security review. */
export function defaultLifetimeSecs(environment: LicenseEnvironment): number {
    return environment === 'self_host_saas'
        ? SELF_HOST_TOKEN_LIFETIME_SECS
        : CONNECTED_TOKEN_LIFETIME_SECS
}

function signingKey(): string {
    const key = process.env.MEMORY_LICENSE_SIGNING_KEY
    if (!key) {
        // Dev fallback — matches the public key compiled into the
        // Rust engine's license::LICENSE_PUBLIC_KEY_PEM. Replace via
        // MEMORY_LICENSE_SIGNING_KEY for QA/prod.
        return `-----BEGIN PRIVATE KEY-----
REPLACE_WITH_YOUR_OWN_BASE64_PRIVATE_KEY_SEE_README
-----END PRIVATE KEY-----`
    }
    return key
}

export type IssueLicenseTokenInput = {
    customerId: string
    planTier: LicenseTier
    memoryCap: number
    features: string[]
    environment: LicenseEnvironment
    hostBinding?: string | null
    jti?: string
    lifetimeSecs?: number
}

export const licenseSigningService = {
    /** Sign an engine-license JWT. Returns the token string.
     *  Async because `jose`'s SignJWT is async — the Ed25519
     *  signing primitive lives in WebCrypto, which is promise-based. */
    async issue(input: IssueLicenseTokenInput): Promise<string> {
        const now = Math.floor(Date.now() / 1000)
        const lifetime = input.lifetimeSecs ?? defaultLifetimeSecs(input.environment)
        const claims: LicenseClaims = {
            customer_id: input.customerId,
            plan_tier: input.planTier,
            memory_cap: input.memoryCap,
            features: input.features,
            environment: input.environment,
            ...(input.hostBinding ? { host_binding: input.hostBinding } : {}),
            iat: now,
            exp: now + lifetime,
            // Clamped at BOTH ends, because exp and refresh_at answer
            // different questions. Half-life alone would have a 365-day
            // self-host token checking in every six months — so a revocation
            // could not reach a perfectly reachable engine for half a year.
            // The ceiling means a connected install always checks in daily
            // whatever its lifetime; an air-gapped one simply fails that
            // check and keeps running on its long `exp`, which is the point.
            refresh_at:
                now +
                Math.min(
                    MAX_REFRESH_INTERVAL_SECS,
                    Math.max(MIN_REFRESH_INTERVAL_SECS, lifetime / 2),
                ),
            ...(input.jti ? { jti: input.jti } : {}),
        }
        const privateKey = await importPKCS8(signingKey(), 'EdDSA')
        return new SignJWT(claims as unknown as Record<string, unknown>)
            .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
            .sign(privateKey)
    },

    /** Decode without verification — used in tests + debugging.
     *  Production code paths never call this; the Rust engine is the
     *  source of truth for verification. */
    decodeUnsafe(token: string): LicenseClaims | null {
        try {
            return decodeJwt(token) as unknown as LicenseClaims
        }
        catch {
            return null
        }
    },

    /** Estimated next-refresh ISO timestamp for telemetry. */
    nextRefreshIso(claims: LicenseClaims): string {
        return dayjs.unix(claims.refresh_at).toISOString()
    },
}
