import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Outcome loop — the decision → action → outcome closed-loop learning
 * primitive (tf.learning). Decisions and outcomes themselves are ordinary
 * clawdbot_memory_item rows (type = 'decision' / 'outcome'); these three side
 * tables add the causal traversal + online calibration state the memory-item
 * store can't express.
 *
 * The engine (thinkfleet-memory-engine, crates/memory-retrieve) reads/writes
 * these on its extras_pool. It carries the same schema as an embedded sqlx
 * migration (0005_outcome_loop.sql), but the engine does NOT run its own
 * migrations in the SaaS deployment — the schema is owned here, by TypeORM,
 * exactly like memory_event / platform_license_state / the typed-attribute
 * tables. Without this migration the tables never exist and every
 * recordDecision / recordOutcome fails with
 * `relation "memory_outcome_loop_idem" does not exist`.
 *
 * Column types mirror 0005 exactly (camelCase, varchar(21) nanoid ids).
 */
export class AddOutcomeLoopTables3580000000000 implements MigrationInterface {
    name = 'AddOutcomeLoopTables3580000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── memory_decision_link (causal-link index) ─────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_decision_link" (
                "id"                varchar(21) PRIMARY KEY NOT NULL,
                "platformId"        varchar(21) NOT NULL,
                "projectId"         varchar(21),
                "subjectKind"       varchar(64) NOT NULL,
                "subjectExternalId" varchar(128) NOT NULL,
                "decisionId"        varchar(21) NOT NULL,
                "refId"             varchar(64) NOT NULL,
                "refType"           varchar(32) NOT NULL,
                "weight"            double precision NOT NULL DEFAULT 1.0,
                "created"           timestamptz NOT NULL DEFAULT now()
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_decision_link_decision"
                ON "memory_decision_link" ("projectId", "decisionId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_decision_link_subject"
                ON "memory_decision_link" ("projectId", "subjectKind", "subjectExternalId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_decision_link_ref"
                ON "memory_decision_link" ("platformId", "refId")
        `)

        // ── memory_calibration_accumulator (online Beta-Binomial) ────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_calibration_accumulator" (
                "platformId"    varchar(21) NOT NULL,
                "projectId"     varchar(21),
                "refId"         varchar(64) NOT NULL,
                "refType"       varchar(32) NOT NULL,
                "hits"          double precision NOT NULL DEFAULT 0,
                "misses"        double precision NOT NULL DEFAULT 0,
                "rewardSum"     double precision NOT NULL DEFAULT 0,
                "count"         bigint NOT NULL DEFAULT 0,
                "updated"       timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY ("platformId", "refId")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_calibration_acc_project"
                ON "memory_calibration_accumulator" ("platformId", "projectId")
        `)

        // ── memory_outcome_loop_idem (idempotency / exactly-once) ────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_outcome_loop_idem" (
                "platformId"     varchar(21) NOT NULL,
                "projectId"      varchar(21),
                "kind"           varchar(16) NOT NULL,
                "idempotencyKey" varchar(128) NOT NULL,
                "entityId"       varchar(21) NOT NULL,
                "created"        timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY ("platformId", "kind", "idempotencyKey")
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_outcome_loop_idem"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_calibration_acc_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_calibration_accumulator"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_decision_link_ref"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_decision_link_subject"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_decision_link_decision"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_decision_link"`)
    }
}
