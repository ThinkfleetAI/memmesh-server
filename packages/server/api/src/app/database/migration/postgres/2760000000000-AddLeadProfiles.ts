import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Lead Profiles — entity enrichment pillar (foundation).
 *
 * Five tables make up the profile graph:
 *   enrichment_profile      — root row per company / person
 *   enrichment_attribute    — many-per-profile, source-attributed values
 *   enrichment_link         — Profile↔Profile relationships
 *   enrichment_job          — orchestration job
 *   enrichment_source_run   — per-source execution log inside a job
 *
 * See growth_os_ideas backlog for the full architecture; this migration
 * just provisions storage. Sources, orchestrator, and UI ship in
 * subsequent slices.
 */
export class AddLeadProfiles2760000000000 implements MigrationInterface {
    name = 'AddLeadProfiles2760000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "enrichment_profile" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "kind" varchar(16) NOT NULL,
                "primaryIdentifier" varchar(500) NOT NULL,
                "displayName" varchar(255) NOT NULL,
                "status" varchar(32) NOT NULL DEFAULT 'new',
                "score" integer NOT NULL DEFAULT 0,
                "primaryEmail" varchar(320),
                "primaryPhone" varchar(50),
                "primaryWebsite" varchar(500),
                "lastEnrichedAt" TIMESTAMP WITH TIME ZONE,
                "starred" boolean NOT NULL DEFAULT false,
                "metadata" jsonb,
                CONSTRAINT "pk_enrichment_profile" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_profile_project" ON "enrichment_profile" ("projectId", "kind", "status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_profile_starred" ON "enrichment_profile" ("projectId", "starred") WHERE "starred" = true`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_profile_identifier" ON "enrichment_profile" ("projectId", "kind", "primaryIdentifier")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "enrichment_attribute" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "profileId" varchar(21) NOT NULL,
                "attribute" varchar(128) NOT NULL,
                "value" text NOT NULL,
                "sourceName" varchar(64) NOT NULL,
                "confidence" integer NOT NULL DEFAULT 50,
                "evidenceUrl" varchar(2048),
                "capturedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "isCanonical" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_enrichment_attribute" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_attribute_profile" ON "enrichment_attribute" ("profileId", "attribute")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_attribute_canonical" ON "enrichment_attribute" ("profileId", "attribute") WHERE "isCanonical" = true`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_attribute_source" ON "enrichment_attribute" ("sourceName", "capturedAt")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "enrichment_link" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "fromProfileId" varchar(21) NOT NULL,
                "toProfileId" varchar(21) NOT NULL,
                "kind" varchar(32) NOT NULL,
                "startDate" TIMESTAMP WITH TIME ZONE,
                "endDate" TIMESTAMP WITH TIME ZONE,
                "sourceName" varchar(64) NOT NULL,
                "confidence" integer NOT NULL DEFAULT 50,
                "evidenceUrl" varchar(2048),
                CONSTRAINT "pk_enrichment_link" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_link_from" ON "enrichment_link" ("fromProfileId", "kind")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_link_to" ON "enrichment_link" ("toProfileId", "kind")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "enrichment_job" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "profileId" varchar(21) NOT NULL,
                "kind" varchar(16) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'pending',
                "sourcesRequested" jsonb NOT NULL DEFAULT '[]',
                "startedAt" TIMESTAMP WITH TIME ZONE,
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "errors" jsonb NOT NULL DEFAULT '[]',
                "costCredits" integer NOT NULL DEFAULT 0,
                "triggeredByUserId" varchar(21),
                CONSTRAINT "pk_enrichment_job" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_job_profile" ON "enrichment_job" ("profileId", "created")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_job_status" ON "enrichment_job" ("status", "created") WHERE "status" IN ('pending', 'running')`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "enrichment_source_run" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "jobId" varchar(21) NOT NULL,
                "profileId" varchar(21) NOT NULL,
                "sourceName" varchar(64) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'pending',
                "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "attributesAdded" integer NOT NULL DEFAULT 0,
                "linksAdded" integer NOT NULL DEFAULT 0,
                "error" text,
                "costCredits" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_enrichment_source_run" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_source_run_job" ON "enrichment_source_run" ("jobId", "sourceName")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_enrichment_source_run_profile" ON "enrichment_source_run" ("profileId", "sourceName", "completedAt")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "enrichment_source_run"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "enrichment_job"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "enrichment_link"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "enrichment_attribute"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "enrichment_profile"`)
    }
}
