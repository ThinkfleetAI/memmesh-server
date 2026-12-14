import { redisConnections } from '../../database/redis-connections'

/**
 * Per-(project, tool) rate limiting for memory MCP tools.
 *
 * Goal: prevent a misbehaving agent or runaway loop from hammering
 * the memory layer. Token bucket would be more accurate but a
 * fixed-window INCR+EXPIRE is enough for v1: simple, atomic, and
 * cheap. Keys naturally expire so no cleanup job needed.
 *
 * Read tools default 120/min, write tools default 60/min — overridable
 * via env vars. Limits are per project, not per agent — so multiple
 * agents within a project share the budget. That's intentional: it
 * matches "this customer is making N memory calls per minute" which
 * is the actual abuse concern.
 *
 * Set both env vars to 0 to disable rate limiting entirely (e.g.
 * in dev / smoke).
 */

const READ_LIMIT_PER_MIN = Math.max(0, Number(process.env.AP_MEMORY_TOOL_RATE_LIMIT_READ ?? 120))
const WRITE_LIMIT_PER_MIN = Math.max(0, Number(process.env.AP_MEMORY_TOOL_RATE_LIMIT_WRITE ?? 60))

const READ_TOOLS = new Set([
    'memory_recall',
    'memory_search',
    'memory_lookup_contact',
    'memory_get_profile',
    'memory_list_preferences',
    'memory_block_get',
    'memory_block_list',
])

const WRITE_TOOLS = new Set([
    'memory_remember',
    'memory_supersede',
    'memory_record_fact',
    'memory_forget',
    'memory_block_set',
    'memory_block_append',
])

export type RateLimitVerdict =
    | { ok: true }
    | { ok: false, retryAfterSec: number, limit: number, window: 'minute' }

export async function checkMemoryRateLimit(
    projectId: string,
    toolName: string,
): Promise<RateLimitVerdict> {
    const limit = READ_TOOLS.has(toolName)
        ? READ_LIMIT_PER_MIN
        : WRITE_TOOLS.has(toolName)
            ? WRITE_LIMIT_PER_MIN
            : Math.max(READ_LIMIT_PER_MIN, WRITE_LIMIT_PER_MIN) // unknown tool — use the more permissive cap

    if (limit <= 0) return { ok: true } // disabled

    const window = 60
    const bucket = Math.floor(Date.now() / 1000 / window)
    const key = `mem-rate:${projectId}:${toolName}:${bucket}`

    const redis = await redisConnections.useExisting()
    const count = await redis.incr(key)
    if (count === 1) {
        // First hit in this bucket — set expiry so the key clears itself.
        await redis.expire(key, window + 5)
    }

    if (count > limit) {
        const ttl = await redis.ttl(key)
        return {
            ok: false,
            retryAfterSec: ttl > 0 ? ttl : window,
            limit,
            window: 'minute',
        }
    }

    return { ok: true }
}
