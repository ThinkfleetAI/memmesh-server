import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * A `speaker` axis on memories, and indexes that make speaker and session
 * usable as retrieval dimensions.
 *
 * WHY
 *
 * A memory carries ten fields that could scope a search. Measured across one
 * benchmark conversation of 689 memories, this is what is actually populated:
 *
 *     brainId           100%   1 distinct value   (constant within a brain)
 *     scope             100%   1                  (constant)
 *     type              100%   1                  (constant)
 *     validFrom         100%   19                 <- the only real variation
 *     sessionKey          0%
 *     locationId          0%
 *     chatbotId           0%
 *     chatIdentityId      0%
 *     subjectContactId    0%
 *     category            0%
 *
 * Inside a conversation there is exactly ONE structured dimension to filter or
 * facet on: the date. Everything else is empty or constant, so every question
 * has to be answered by embedding similarity alone — there is nothing else to
 * slice by.
 *
 * That is why subject enumeration uniquely answered 2 questions out of 400: it
 * had no subject axis to use and had to resolve people by name-matching against
 * a project-wide entity table. It is also why the knowledge graph is starved —
 * extraction has no structural scaffolding to extract into.
 *
 * WHY SPEAKER SPECIFICALLY
 *
 * The dependency parser already takes a `speaker` argument, and its own
 * documentation records the value: memory subjects are 77.5% pronouns, and
 * "without the turn's speaker the subject side of every key fails to match.
 * Supplying it took subject+verb match rate from 7.8% to 44.3%."
 *
 * The write path never passes it. The speaker is the first token of nearly
 * every stored memory ("John: I've been playing for a month now"), so this is
 * information we already hold and discard.
 *
 * Nullable, because not every memory has a speaker — an imported document or an
 * admin-authored fact has none, and inventing one would be worse than leaving
 * it unset.
 */
export class AddMemorySpeakerAxis4430000000000 implements MigrationInterface {
    name = 'AddMemorySpeakerAxis4430000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "speaker" varchar(120)
        `)

        // "everything X said in this brain" — the query subject enumeration
        // wanted and could not express.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_brain_speaker"
            ON "clawdbot_memory_item" ("brainId", "speaker")
            WHERE "speaker" IS NOT NULL
        `)

        // "everything in this session" — the referent problem is a session
        // problem: "I've been playing for a month now" is only interpretable
        // beside the turns around it.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_brain_session"
            ON "clawdbot_memory_item" ("brainId", "sessionKey")
            WHERE "sessionKey" IS NOT NULL
        `)

        // Sessions are currently derivable only as (brainId, validFrom), since
        // sessionKey is unpopulated everywhere. This index makes that grouping
        // cheap until sessionKey is backfilled, and stays useful afterwards for
        // date-window retrieval.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_brain_validfrom"
            ON "clawdbot_memory_item" ("brainId", "validFrom")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_brain_validfrom"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_brain_session"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_brain_speaker"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "speaker"`)
    }
}
