import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Prediction ledger — the missing keystone of the prediction flywheel.
 *
 * The engine already predicts (crates/memory-retrieve mining/predict*.rs),
 * abstains, emits intervals, and re-weights confidence from outcomes
 * (outcome_loop). What it CANNOT do today is prove the probabilistic target
 * predictors are calibrated, because feedback is counter-based (pattern
 * hit/miss) — there is no durable (prediction, realized-outcome) row to score.
 *
 * This table is that row. Each prediction is persisted at creation with its
 * probability / value / interval / confidence + provenance; a resolver later
 * stamps the realized outcome once the horizon elapses (or a matching outcome
 * is recorded). The pair is then scored by mining::scoring (Brier / log-loss /
 * ECE / coverage) — the offline backtest and the live reliability curve both
 * read from here. It is the proprietary, compounding asset: (prediction →
 * realized outcome) pairs on the customer's own domain that no competitor can
 * back-fill.
 *
 * Schema-ownership mirrors memory_decision_link / memory_calibration_accumulator
 * (AddOutcomeLoopTables3580000000000): TypeORM owns it in the SaaS deployment;
 * the engine reads/writes it on its extras_pool and carries the same DDL as a
 * NEW embedded sqlx migration (never edit an applied one — checksum brick).
 * camelCase columns, varchar(21) nanoid ids, exactly like the outcome-loop set.
 */
export class AddPredictionLedger3680000000000 implements MigrationInterface {
    name = 'AddPredictionLedger3680000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_prediction" (
                "id"                  varchar(21) PRIMARY KEY NOT NULL,
                "platformId"          varchar(21) NOT NULL,
                "projectId"           varchar(21),
                "brainId"             varchar(21),
                "subjectKind"         varchar(64) NOT NULL,
                "subjectExternalId"   varchar(128) NOT NULL,
                -- what was predicted: event_occurrence | event_time | numeric | anomaly | pattern
                "targetType"          varchar(32) NOT NULL,
                "targetKey"           varchar(128),
                -- the prediction itself (nullable per target family)
                "predictedProbability" double precision,
                "predictedValue"      double precision,
                "intervalLower"       double precision,
                "intervalUpper"       double precision,
                "confidence"          double precision NOT NULL DEFAULT 0,
                "abstained"           boolean NOT NULL DEFAULT false,
                "horizonDays"         double precision,
                -- provenance: the memory ids / pattern refs this was informed_by
                -- (verifiability + the join key into the outcome loop)
                "provenanceRefs"      jsonb,
                "modelVersion"        varchar(64),
                "madeAt"              timestamptz NOT NULL DEFAULT now(),
                -- the resolver picks up rows where resolvedAt IS NULL AND resolveAfter <= now()
                "resolveAfter"        timestamptz,
                -- stamped at resolution (nullable until then)
                "resolvedAt"          timestamptz,
                "realizedOutcome"     boolean,
                "realizedValue"       double precision,
                -- how it was resolved: horizon_elapsed | outcome_recorded | activity_observed
                "resolutionSource"    varchar(32)
            )
        `)
        // Per-subject history (verifiability + per-subject calibration).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_prediction_subject"
                ON "memory_prediction" ("projectId", "subjectKind", "subjectExternalId")
        `)
        // The resolver's work queue: unresolved rows whose horizon has elapsed.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_prediction_pending"
                ON "memory_prediction" ("platformId", "resolveAfter")
                WHERE "resolvedAt" IS NULL
        `)
        // Scoring queries: per brain + target type over a time window.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_prediction_scoring"
                ON "memory_prediction" ("projectId", "brainId", "targetType", "madeAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_prediction_scoring"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_prediction_pending"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_prediction_subject"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_prediction"`)
    }
}
