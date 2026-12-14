import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Prediction target registry — a declared target becomes a durable, named object.
 *
 * `PredictRequest.target` describes what to predict for the lifetime of a single
 * RPC and then ceases to exist. That is enough to answer a question once, but a
 * target with no identity cannot be scheduled, monitored over time, backfilled,
 * compared across model versions, or authored by a customer — and every v2
 * capability queued behind it (conformal coverage per target, drift detection,
 * per-tenant models, natural-language target authoring) needs a stable key.
 *
 * memory_prediction already stamps a `targetKey` on every prediction, but with
 * no registry there is nothing to join those keys TO. Naming the spec is what
 * makes predictions taken months apart recognisable as answers to the same
 * question, which is the precondition for measuring calibration at all.
 *
 * `maxIntervalWidth` is the declared usable precision: the width above which an
 * estimate is not actionable for this target's purpose, so the predictor should
 * abstain rather than return a technically-correct but useless interval. It
 * lives on the definition because it is a property of the QUESTION, not of any
 * one asking of it. The conformal layer consumes it.
 *
 * Schema-ownership mirrors AddPredictionLedger3680000000000 / the outcome-loop
 * set: TypeORM owns it here, and the engine carries byte-identical IF NOT EXISTS
 * DDL as embedded sqlx migration 0020_prediction_target_registry.sql so a
 * standalone engine is self-sufficient. Whichever runs first wins; because the
 * DDL matches there is no drift. camelCase columns, varchar(21) nanoid ids.
 */
export class AddPredictionTargetRegistry4410000000000 implements MigrationInterface {
    name = 'AddPredictionTargetRegistry4410000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_prediction_target" (
                "id"               varchar(21) PRIMARY KEY NOT NULL,
                "platformId"       varchar(21) NOT NULL,
                "projectId"        varchar(21) NOT NULL,
                -- Targets can be brain-scoped (a marketplace brain declaring
                -- what it predicts) or project-wide (NULL).
                "brainId"          varchar(21),
                -- The caller-facing key: predict(target_name = "will_churn_90d").
                "name"             varchar(128) NOT NULL,
                -- event_occurrence | event_time | numeric | anomaly
                "kind"             varchar(32) NOT NULL,
                -- The target spec (mirrors the PredictionTarget proto message).
                "eventType"        varchar(128),
                "attributeKey"     varchar(128),
                "lookbackDays"     integer,
                -- The horizon this target is DEFINED over. Calibration is only
                -- comparable across predictions made at the same horizon, so it
                -- belongs to the definition, not the call.
                "horizonDays"      integer,
                -- Declared usable interval width (see header). NULL = no requirement.
                "maxIntervalWidth" double precision,
                "description"      text,
                "enabled"          boolean NOT NULL DEFAULT true,
                "createdByUserId"  varchar(21),
                "created"          timestamptz NOT NULL DEFAULT now(),
                "updated"          timestamptz NOT NULL DEFAULT now()
            )
        `)
        // The resolution path: (tenant, name) -> spec, on every predict call
        // that names a target. Unique so a name is an unambiguous handle within
        // a project — and it is the arbiter for DefineTarget's upsert.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_prediction_target_name"
                ON "memory_prediction_target" ("platformId", "projectId", "name")
        `)
        // Listing a brain's declared targets (Brain Studio / marketplace card).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_prediction_target_brain"
                ON "memory_prediction_target" ("platformId", "projectId", "brainId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_prediction_target_brain"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_prediction_target_name"')
        await queryRunner.query('DROP TABLE IF EXISTS "memory_prediction_target"')
    }
}
