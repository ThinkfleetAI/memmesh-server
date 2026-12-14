// Secrets broker — an agent REQUESTS scoped, time-boxed access to a stored
// secret, and every grant/deny/revoke is recorded as an immutable, auditable
// row (`secret_access_grant`). The broker NEVER returns the secret value to the
// caller — it issues a time-boxed AUTHORIZATION (grant id + expiry); the actual
// credential is used server-side within the grant window by the internal
// connector path. Least privilege: the LLM/agent never sees the plaintext.
//
// SaaS-owned audit: the grant row is the source of truth (append-only creation +
// timestamped status transitions). The memmesh-OSS / engine broker is a separate
// implementation that appends to the engine's hash-chained audit trail.

/** Lifecycle of a single access request. Terminal except `granted`, which
 *  transitions to `revoked` (explicit) or is treated as `expired` past its TTL. */
export enum SecretGrantStatus {
    GRANTED = 'granted',
    DENIED = 'denied',
    REVOKED = 'revoked',
    EXPIRED = 'expired',
}

/** A recorded access decision. The row is immutable at creation except for the
 *  revoke transition (`status` → revoked, `revokedAt`). */
export type SecretAccessGrant = {
    id: string
    created: Date
    updated: Date
    platformId: string
    projectId: string | null
    /** Resolved secret id, or null when the name didn't resolve (a deny). */
    secretId: string | null
    /** The secret the caller asked for, by name (what the agent references). */
    secretName: string
    /** Who requested — e.g. `mcp:caller`. Capped to 128 chars. */
    actor: string
    /** Why access was requested (free text, for the audit trail). */
    reason: string | null
    status: SecretGrantStatus
    /** Set when status === denied — machine-readable cause. */
    denyReason: string | null
    grantedAt: Date | null
    expiresAt: Date | null
    revokedAt: Date | null
}

/** TTL bounds for a grant, in seconds. A request outside the range is clamped
 *  (never rejected) — a broker that silently over-grants is worse than one that
 *  quietly caps. 1h default cap keeps blast radius small. */
export const MIN_TTL_SECONDS = 60
export const MAX_TTL_SECONDS = 3600
export const DEFAULT_TTL_SECONDS = 900

/** Clamp a requested TTL into [MIN, MAX], defaulting when unset/non-finite.
 *  Pure — the policy knob the broker enforces on every grant. */
export function clampTtlSeconds(requested: number | undefined): number {
    if (requested === undefined || !Number.isFinite(requested)) {
        return DEFAULT_TTL_SECONDS
    }
    return Math.min(Math.max(Math.floor(requested), MIN_TTL_SECONDS), MAX_TTL_SECONDS)
}

/** Is a grant currently usable? Only a non-revoked `granted` row whose expiry is
 *  still in the future. Pure (time injected) so it's testable and so the read
 *  path and the sweep agree exactly. */
export function grantIsActive(
    grant: Pick<SecretAccessGrant, 'status' | 'expiresAt'>,
    now: number,
): boolean {
    if (grant.status !== SecretGrantStatus.GRANTED) {
        return false
    }
    if (grant.expiresAt === null) {
        return false
    }
    return new Date(grant.expiresAt).getTime() > now
}
