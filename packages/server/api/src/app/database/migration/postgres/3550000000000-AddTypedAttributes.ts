import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Typed-attribute layer — the keystone that lets the engine reason over
 * structured/numeric data (credit scores, sensor readings, balances) instead
 * of opaque metadata JSON.
 *
 * Mirrors the engine's sqlx migration 0004_typed_attributes.sql. In SaaS,
 * TypeORM is the authoritative schema creator (memory-retrieve does NOT run
 * migrations on boot), so these tables must be created here for the engine's
 * typed-attribute RPCs to work.
 *
 *   memory_attribute_registry     — per (platform, project) field definitions
 *   memory_typed_observation      — high-volume measurements, HASH-partitioned by platformId
 *   memory_attribute_accumulator  — per (subject, attribute) running stats, O(1) updates
 *   memory_ingest_ledger          — exactly-once guard for accumulation
 *
 * All statements use IF NOT EXISTS so this is a no-op against a DB that
 * already has the tables (e.g. one bootstrapped by the engine's own sqlx
 * migrations in a standalone deployment).
 */
export class AddTypedAttributes3550000000000 implements MigrationInterface {
    name = 'AddTypedAttributes3550000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── registry ───────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_attribute_registry" (
                "id"            varchar(21) PRIMARY KEY NOT NULL,
                "created"       timestamptz NOT NULL DEFAULT now(),
                "updated"       timestamptz NOT NULL DEFAULT now(),
                "platformId"    varchar(21) NOT NULL,
                "projectId"     varchar(21),
                "attributeKey"  varchar(128) NOT NULL,
                "dataType"      varchar(16) NOT NULL,
                "unit"          varchar(32),
                "minValid"      double precision,
                "maxValid"      double precision,
                "required"      boolean NOT NULL DEFAULT false,
                "metadata"      jsonb
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_attr_registry_key"
                ON "memory_attribute_registry" ("platformId", COALESCE("projectId", ''), "attributeKey")
        `)

        // ── typed observations (HASH-partitioned by platformId) ──
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_typed_observation" (
                "id"                  varchar(21) NOT NULL,
                "platformId"          varchar(21) NOT NULL,
                "projectId"           varchar(21),
                "subjectKind"         varchar(64) NOT NULL,
                "subjectExternalId"   varchar(128) NOT NULL,
                "attributeKey"        varchar(128) NOT NULL,
                "valueNumeric"        double precision,
                "valueText"           text,
                "valueBool"           boolean,
                "valueTs"             timestamptz,
                "observedAt"          timestamptz NOT NULL,
                "source"              varchar(100),
                "trust"               real NOT NULL DEFAULT 1.0,
                "qualityScore"        real NOT NULL DEFAULT 1.0,
                "status"              varchar(16) NOT NULL DEFAULT 'accepted',
                "ingestedAt"          timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY ("id", "platformId")
            ) PARTITION BY HASH ("platformId")
        `)
        for (let i = 0; i < 16; i++) {
            await queryRunner.query(`
                CREATE TABLE IF NOT EXISTS "memory_typed_observation_p${i.toString().padStart(2, '0')}"
                    PARTITION OF "memory_typed_observation"
                    FOR VALUES WITH (MODULUS 16, REMAINDER ${i})
            `)
        }
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_typed_obs_subject"
                ON "memory_typed_observation" ("platformId", "subjectKind", "subjectExternalId", "attributeKey", "observedAt" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_typed_obs_range"
                ON "memory_typed_observation" ("platformId", "projectId", "attributeKey", "valueNumeric")
        `)

        // ── accumulator ─────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_attribute_accumulator" (
                "platformId"          varchar(21) NOT NULL,
                "subjectKind"         varchar(64) NOT NULL,
                "subjectExternalId"   varchar(128) NOT NULL,
                "attributeKey"        varchar(128) NOT NULL,
                "projectId"           varchar(21),
                "count"               bigint NOT NULL DEFAULT 0,
                "sum"                 double precision NOT NULL DEFAULT 0,
                "sumSq"               double precision NOT NULL DEFAULT 0,
                "minVal"              double precision,
                "maxVal"              double precision,
                "lastVal"             double precision,
                "lastObservedAt"      timestamptz,
                "cumulative"          double precision NOT NULL DEFAULT 0,
                "ewma"                double precision,
                "ewmaVar"             double precision,
                "updated"             timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY ("platformId", "subjectKind", "subjectExternalId", "attributeKey")
            )
        `)

        // ── ingest ledger (exactly-once accumulation guard) ─────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_ingest_ledger" (
                "observationId"  varchar(21) PRIMARY KEY NOT NULL,
                "appliedAt"      timestamptz NOT NULL DEFAULT now()
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_ingest_ledger"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_attribute_accumulator"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_typed_observation"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_attribute_registry"`)
    }
}
