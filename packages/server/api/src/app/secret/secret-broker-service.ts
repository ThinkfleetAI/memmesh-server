import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull, LessThanOrEqual } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { SecretAccessGrantEntity } from './secret-access-grant-entity'
import {
    clampTtlSeconds,
    grantIsActive,
    SecretAccessGrant,
    SecretGrantStatus,
} from './secret-broker-types'
import { secretManagerService } from './secret-manager-service'

const grantRepo = repoFactory(SecretAccessGrantEntity)

type RequestAccessParams = {
    platformId: string
    projectId: string | null
    /** Who is asking — e.g. `mcp:caller`. */
    actor: string
    /** The secret to request, by name. */
    secretName: string
    reason?: string
    ttlSeconds?: number
}

/**
 * Secrets broker (SaaS). An agent requests scoped, time-boxed access to a stored
 * secret; every grant / deny / revoke is an immutable audit row. The broker
 * issues an AUTHORIZATION (grant id + expiry) — it NEVER returns the secret
 * value, so the plaintext never reaches the LLM/agent. The internal connector
 * path uses the grant within its window; the memmesh-OSS / engine broker is a
 * separate implementation on the hash-chained audit log.
 */
export const secretBrokerService = (log: FastifyBaseLogger) => ({
    /**
     * Record an access request and its decision. Resolves the secret by name
     * (platform+project scoped): unknown name → an audited `denied` row; known →
     * a `granted` row with a clamped TTL. Always returns the persisted decision,
     * never throws for a normal deny (the caller shows the reason).
     */
    async requestAccess({
        platformId,
        projectId,
        actor,
        secretName,
        reason,
        ttlSeconds,
    }: RequestAccessParams): Promise<SecretAccessGrant> {
        const now = new Date()
        const secrets = await secretManagerService(log).list({ platformId, projectId })
        const match = secrets.find((s) => s.name === secretName)

        const base = {
            id: apId(),
            platformId,
            projectId,
            secretName,
            actor: actor.substring(0, 128),
            reason: reason ?? null,
        }

        if (match === undefined) {
            const denied = await grantRepo().save({
                ...base,
                secretId: null,
                status: SecretGrantStatus.DENIED,
                denyReason: 'unknown_secret',
                grantedAt: null,
                expiresAt: null,
                revokedAt: null,
            })
            log.info({ platformId, projectId, secretName, actor }, 'secret access DENIED (unknown secret)')
            return denied
        }

        const ttl = clampTtlSeconds(ttlSeconds)
        const expiresAt = new Date(now.getTime() + ttl * 1000)
        const granted = await grantRepo().save({
            ...base,
            secretId: match.id,
            status: SecretGrantStatus.GRANTED,
            denyReason: null,
            grantedAt: now,
            expiresAt,
            revokedAt: null,
        })
        log.info(
            { platformId, projectId, secretName, actor, grantId: granted.id, expiresAt },
            'secret access GRANTED',
        )
        return granted
    },

    /** Revoke an active grant early. Idempotent-ish: only a currently-granted row
     *  transitions to revoked. Returns the row (or null if not found / not this
     *  platform). */
    async revoke({ platformId, id }: { platformId: string, id: string }): Promise<SecretAccessGrant | null> {
        const grant = await grantRepo().findOneBy({ id, platformId })
        if (grant === null || grant.status !== SecretGrantStatus.GRANTED) {
            return grant
        }
        grant.status = SecretGrantStatus.REVOKED
        grant.revokedAt = new Date()
        const saved = await grantRepo().save(grant)
        log.info({ platformId, grantId: id }, 'secret access REVOKED')
        return saved
    },

    /** The recent grant history for a project (newest first) — the audit view. */
    async listGrants({
        platformId,
        projectId,
        limit = 50,
    }: {
        platformId: string
        projectId: string | null
        limit?: number
    }): Promise<SecretAccessGrant[]> {
        return grantRepo().find({
            // projectId null → `IS NULL` (platform-scoped secrets), not "any project".
            where: { platformId, projectId: projectId === null ? IsNull() : projectId },
            order: { created: 'DESC' },
            take: Math.min(Math.max(limit, 1), 200),
        })
    },

    /** Whether an active grant currently exists for a secret + actor. The check
     *  the internal connector path calls before honouring a request. */
    async hasActiveGrant({
        platformId,
        projectId,
        secretName,
        actor,
    }: {
        platformId: string
        projectId: string | null
        secretName: string
        actor: string
    }): Promise<boolean> {
        const grants = await grantRepo().find({
            where: {
                platformId,
                projectId: projectId === null ? IsNull() : projectId,
                secretName,
                actor: actor.substring(0, 128),
                status: SecretGrantStatus.GRANTED,
            },
        })
        const now = Date.now()
        return grants.some((g) => grantIsActive(g, now))
    },

    /** Lazily flip elapsed grants to `expired` so the audit view is truthful and
     *  the active-grant set stays small. Safe to run on a schedule; idempotent. */
    async sweepExpired(): Promise<number> {
        const result = await grantRepo().update(
            {
                status: SecretGrantStatus.GRANTED,
                expiresAt: LessThanOrEqual(new Date()),
            },
            { status: SecretGrantStatus.EXPIRED },
        )
        return result.affected ?? 0
    },
})
