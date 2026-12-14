import { MemorySettings, UpdateMemorySettingsRequest } from '@activepieces/shared'

import { databaseConnection } from '../database/database-connection'

/**
 * Per-project fine-tuning knobs, stored on `project.metadata.memorySettings`
 * (no migration — same approach as `memoryExtractionDisabled`). Reads merge the
 * stored overrides over an empty base; the shell fills engine-request slots
 * from these only when a caller omits a value.
 *
 * `get` sits on the search hot path, so reads are memoized for CACHE_TTL_MS.
 * `set` drops the entry, making a save visible on the next request. The cache
 * is per-process; a stale read on another instance lasts at most the TTL,
 * which is fine for what these are (defaults, not access control).
 */
const PROJECT_META_MEMORY_SETTINGS = 'memorySettings'
const CACHE_TTL_MS = 30_000

type CacheEntry = { value: MemorySettings, expiresAt: number }
const cache = new Map<string, CacheEntry>()

async function load(projectId: string): Promise<MemorySettings> {
    const rows = await databaseConnection().query(
        'SELECT "metadata" FROM "project" WHERE "id" = $1 LIMIT 1',
        [projectId],
    )
    const metadata = rows[0]?.metadata as Record<string, unknown> | null | undefined
    return (metadata?.[PROJECT_META_MEMORY_SETTINGS] as MemorySettings | undefined) ?? {}
}

export const memorySettingsService = {
    async get(projectId: string): Promise<MemorySettings> {
        const hit = cache.get(projectId)
        if (hit && hit.expiresAt > Date.now()) {
            return hit.value
        }
        const value = await load(projectId)
        cache.set(projectId, { value, expiresAt: Date.now() + CACHE_TTL_MS })
        return value
    },

    /** Shallow-merge the patch (per knob group) over the stored settings. */
    async set(
        projectId: string,
        patch: UpdateMemorySettingsRequest,
    ): Promise<MemorySettings> {
        const current = await load(projectId)
        const merged: MemorySettings = {
            predict: { ...current.predict, ...patch.predict },
            context: { ...current.context, ...patch.context },
            retrieval: { ...current.retrieval, ...patch.retrieval },
            consolidate: { ...current.consolidate, ...patch.consolidate },
            autoBrain: { ...current.autoBrain, ...patch.autoBrain },
            // Precedence is a structured policy (ordered list + overrides), not
            // a bag of scalar knobs, so replace it wholesale when the patch
            // carries one and otherwise keep what's stored.
            precedence: patch.precedence ?? current.precedence,
        }
        await databaseConnection().query(
            `UPDATE "project"
             SET "metadata" = COALESCE("metadata", '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb),
                 "updated"  = now()
             WHERE "id" = $1`,
            [projectId, PROJECT_META_MEMORY_SETTINGS, JSON.stringify(merged)],
        )
        cache.delete(projectId)
        return merged
    },
}
