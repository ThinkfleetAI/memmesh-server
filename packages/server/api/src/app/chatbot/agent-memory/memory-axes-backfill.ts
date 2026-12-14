import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { deriveSessionKey, parseSpeaker } from './memory-axes'

/**
 * Populate `speaker` and `sessionKey` on memories written before those axes
 * existed.
 *
 * WHY THIS IS NEEDED
 *
 * Both columns are derived in `create()`, so they are populated for anything
 * written after #360 and NULL for everything written before. There was no
 * backfill, which meant the axes were 0% populated on every existing corpus —
 * including the benchmark one — and the search filters added in #372 had
 * nothing to filter on. A filter over an all-NULL column does not fail; it just
 * returns nothing, so the feature looks broken rather than unpopulated.
 *
 * Both values are derived from data already on the row — the `"Name: ..."`
 * prefix and `validFrom` — so this needs no model, no network call, and no
 * external service. It is pure re-derivation.
 *
 * PAGING
 *
 * Explicit offset, like every other backfill here. A ledger-style "WHERE
 * speaker IS NULL" cannot exclude the rows that legitimately have no speaker —
 * a memory with no `Name:` prefix stays NULL forever — so a NOT-EXISTS loop
 * re-reads the same prefix until it gives up. That exact shape re-read one
 * prefix 299 times on an earlier backfill here.
 */

export type AxesBackfillResult = {
    scanned: number
    speakerSet: number
    sessionKeySet: number
    nextOffset: number
    done: boolean
    samples: string[]
}

export async function backfillMemoryAxes(params: {
    platformId: string
    projectId: string | null
    brainId?: string | null
    limit?: number
    offset?: number
    dryRun?: boolean
    log: FastifyBaseLogger
}): Promise<AxesBackfillResult> {
    const { platformId, projectId, brainId, dryRun, log } = params
    const limit = Math.min(5000, Math.max(1, params.limit ?? 1000))
    const offset = Math.max(0, params.offset ?? 0)
    const ds = databaseConnection()

    const rows = await ds.query(
        `SELECT "id", "content", "validFrom", "speaker", "sessionKey"
           FROM "clawdbot_memory_item"
          WHERE "platformId" = $1
            AND ($2::text IS NULL OR "projectId" = $2)
            AND ($3::text IS NULL OR "brainId" = $3)
          ORDER BY "id"
          LIMIT $4 OFFSET $5`,
        [platformId, projectId, brainId ?? null, limit, offset],
    ) as Array<{
        id: string
        content: string | null
        validFrom: Date | null
        speaker: string | null
        sessionKey: string | null
    }>

    const res: AxesBackfillResult = {
        scanned: rows.length, speakerSet: 0, sessionKeySet: 0,
        nextOffset: offset + rows.length, done: rows.length < limit, samples: [],
    }

    for (const r of rows) {
        // Only fill what is empty. A speaker written at ingest — or corrected by
        // hand — must win over one re-derived from text.
        const speaker = r.speaker ?? parseSpeaker(r.content)
        const sessionKey = r.sessionKey ?? deriveSessionKey({ validFrom: r.validFrom })
        const setSpeaker = r.speaker == null && speaker != null
        const setSession = r.sessionKey == null && sessionKey != null
        if (!setSpeaker && !setSession) continue

        if (res.samples.length < 12) {
            res.samples.push(`${speaker ?? '-'} | ${sessionKey ?? '-'} | ${(r.content ?? '').slice(0, 60)}`)
        }
        if (dryRun) {
            if (setSpeaker) res.speakerSet++
            if (setSession) res.sessionKeySet++
            continue
        }
        try {
            await ds.query(
                `UPDATE "clawdbot_memory_item"
                    SET "speaker" = COALESCE("speaker", $2),
                        "sessionKey" = COALESCE("sessionKey", $3)
                  WHERE "id" = $1`,
                [r.id, speaker, sessionKey],
            )
            if (setSpeaker) res.speakerSet++
            if (setSession) res.sessionKeySet++
        }
        catch (err) {
            log.warn({ err, id: r.id }, 'memory axes backfill: row failed')
        }
    }
    return res
}
