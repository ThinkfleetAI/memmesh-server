import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Repair back-dated memories whose event time was lost on ingest.
 *
 * `validFrom` is the event-time column behavior mining reads to bucket
 * day-of-week / time-of-day. The SDK's `observe()` and the `/memory/attachments`
 * route both accepted an `occurredAt` and wrote it *only* into the opaque
 * `metadata` blob, never onto `validFrom` — which then defaulted to `now()`.
 *
 * The visible symptom: anyone backfilling history got patterns describing the
 * moment they ran the import ("concentrates on Sunday, clusters around 17:00")
 * instead of when the events actually happened.
 *
 * The true event time was never lost — it's still sitting in
 * `metadata.occurredAt` — so this repairs those rows in place rather than
 * forcing a re-import. Only rows where the two actually disagree are touched,
 * and only when `metadata.occurredAt` parses as a timestamp; anything else is
 * left alone.
 *
 * Re-run mining after this lands to rebuild patterns off the corrected times.
 */
export class RepairMemoryValidFromFromOccurredAt3620000000000 implements MigrationInterface {
    name = 'RepairMemoryValidFromFromOccurredAt3620000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // `metadata` is jsonb. A bad/non-timestamp occurredAt must not abort the
        // migration, so validate with a regex before casting — Postgres has no
        // try_cast, and an invalid input to ::timestamptz is a hard error.
        // `jsonb_typeof(... -> 'occurredAt') = 'string'` covers both "key is
        // absent" (NULL) and "key is not a string", so there's no need for the
        // jsonb `?` existence operator — which is worth avoiding anyway, since
        // `?` collides with the placeholder syntax of some drivers.
        const result = await queryRunner.query(`
      UPDATE "clawdbot_memory_item"
      SET "validFrom" = ("metadata" ->> 'occurredAt')::timestamptz
      WHERE jsonb_typeof("metadata" -> 'occurredAt') = 'string'
        AND ("metadata" ->> 'occurredAt') ~ '^\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}'
        AND (
          "validFrom" IS NULL
          OR "validFrom" IS DISTINCT FROM ("metadata" ->> 'occurredAt')::timestamptz
        )
    `)
        // TypeORM surfaces the affected-row count as the second element for
        // UPDATE. Log it — an operator needs to know how many rows moved, and
        // whether a mining re-run is worth kicking off.
        const affected = Array.isArray(result) ? result[1] : undefined
        // eslint-disable-next-line no-console
        console.log(
            `[RepairMemoryValidFromFromOccurredAt] repaired validFrom on ${affected ?? 'unknown'} memory rows`,
        )
    }

    public async down(): Promise<void> {
        // Not reversible: the pre-repair `validFrom` was the ingest timestamp,
        // which is wrong data we deliberately overwrote. `created` still holds
        // the ingest time if anyone genuinely needs it, so nothing is lost.
    }
}
