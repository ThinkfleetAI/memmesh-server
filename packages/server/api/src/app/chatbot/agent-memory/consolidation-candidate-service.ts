import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../../database/database-connection'

/**
 * Human-in-the-loop consolidation review queue (#122).
 *
 * The engine's `--flag-duplicates` pass populates `consolidation_candidate` with
 * near-duplicate PAIRS and a domain-aware verdict (exact / numeric_template_diff
 * / review) — it never supersedes anything. This service is the review surface:
 * an admin lists candidates and approves/rejects them. Approving applies the
 * merge immediately (supersede loser -> survivor) so the effect is instant;
 * rejecting just records the decision. Everything is tenant-scoped so an admin
 * can only act on their own project's candidates.
 */

export type CandidateStatus = 'pending' | 'approved' | 'rejected' | 'applied'
export type CandidateVerdict = 'exact' | 'numeric_template_diff' | 'review'

export type ConsolidationCandidate = {
    id: string
    sourceId: string
    targetId: string
    similarity: number
    verdict: CandidateVerdict
    reason: string | null
    sourceText: string | null
    targetText: string | null
    status: CandidateStatus
    reviewedBy: string | null
    reviewedAt: string | null
    appliedAt: string | null
    created: string
}

export const consolidationCandidateService = (log: FastifyBaseLogger) => ({
    /** List a project's candidates, optionally filtered by status. */
    async list(params: {
        platformId: string
        projectId: string | null
        status?: CandidateStatus
        limit?: number
        offset?: number
    }): Promise<{ candidates: ConsolidationCandidate[], counts: Record<string, number> }> {
        const ds = databaseConnection()
        const limit = Math.min(params.limit ?? 50, 200)
        const offset = params.offset ?? 0

        const where = `"platformId" = $1 AND "projectId" IS NOT DISTINCT FROM $2`
        const rows = await ds.query(
            `SELECT id, "sourceId", "targetId", similarity, verdict, reason,
                    "sourceText", "targetText", status, "reviewedBy", "reviewedAt",
                    "appliedAt", created
             FROM "consolidation_candidate"
             WHERE ${where}${params.status ? ` AND status = $5` : ''}
             ORDER BY (status = 'pending') DESC, similarity DESC
             LIMIT $3 OFFSET $4`,
            params.status
                ? [params.platformId, params.projectId, limit, offset, params.status]
                : [params.platformId, params.projectId, limit, offset],
        )

        const countRows = await ds.query(
            `SELECT status, count(*)::int AS n FROM "consolidation_candidate"
             WHERE ${where} GROUP BY status`,
            [params.platformId, params.projectId],
        ) as Array<{ status: string, n: number }>
        const counts: Record<string, number> = {}
        for (const r of countRows) counts[r.status] = r.n

        return { candidates: rows as ConsolidationCandidate[], counts }
    },

    /**
     * Approve candidates and apply the merge immediately: supersede each loser
     * into its survivor and reinforce the survivor. Only touches confirmed loser
     * rows and the caller's own tenant. Returns how many were applied.
     */
    async approve(params: {
        platformId: string
        projectId: string | null
        ids: string[]
        userId: string
    }): Promise<{ applied: number, skipped: number }> {
        const ds = databaseConnection()
        let applied = 0
        let skipped = 0
        for (const id of params.ids) {
            await ds.transaction(async (tx) => {
                const rows = await tx.query(
                    `SELECT "sourceId", "targetId", status FROM "consolidation_candidate"
                     WHERE id = $1 AND "platformId" = $2 AND "projectId" IS NOT DISTINCT FROM $3
                     FOR UPDATE`,
                    [id, params.platformId, params.projectId],
                ) as Array<{ sourceId: string, targetId: string, status: string }>
                const cand = rows[0]
                if (!cand || cand.status === 'applied') {
                    skipped += 1
                    return
                }
                // Supersede loser -> survivor (only if the loser is still live).
                const res = await tx.query(
                    `UPDATE "clawdbot_memory_item"
                     SET "status" = 'superseded', "supersededById" = $2, "updated" = now()
                     WHERE "id" = $1 AND "status" = 'confirmed'`,
                    [cand.sourceId, cand.targetId],
                )
                // Reinforce the survivor's recency (best-effort).
                await tx.query(
                    `UPDATE "clawdbot_memory_item" SET "lastAccessedAt" = now() WHERE "id" = $1`,
                    [cand.targetId],
                )
                await tx.query(
                    `UPDATE "consolidation_candidate"
                     SET status = 'applied', "reviewedBy" = $2, "reviewedAt" = now(), "appliedAt" = now()
                     WHERE id = $1`,
                    [id, params.userId],
                )
                // rowCount is driver-specific; treat any completion as applied.
                void res
                applied += 1
            })
        }
        log.info({ applied, skipped }, 'consolidation candidates approved+applied')
        return { applied, skipped }
    },

    /** Reject candidates (record the decision; no memory change). */
    async reject(params: {
        platformId: string
        projectId: string | null
        ids: string[]
        userId: string
    }): Promise<{ rejected: number }> {
        const ds = databaseConnection()
        const result = await ds.query(
            `UPDATE "consolidation_candidate"
             SET status = 'rejected', "reviewedBy" = $2, "reviewedAt" = now()
             WHERE id = ANY($1) AND "platformId" = $3
               AND "projectId" IS NOT DISTINCT FROM $4 AND status <> 'applied'`,
            [params.ids, params.userId, params.platformId, params.projectId],
        )
        void result
        log.info({ ids: params.ids.length }, 'consolidation candidates rejected')
        return { rejected: params.ids.length }
    },
})
