import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards. Adds:
 *   - `points_campaign` (per-project time-bounded earn modifiers)
 *
 * Time-window queries hit (projectId, enabled, startsAt, endsAt) on
 * every spend event — index sized for that exact lookup. The
 * conditions column is JSONB; we filter conditions at the app layer
 * (no JSONB index needed for v1 because campaign counts per project
 * are expected to be small — single digits to low double digits).
 */
export class AddPointsCampaign3180000000000 implements MigrationInterface {
    name = 'AddPointsCampaign3180000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "points_campaign" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "name" character varying(120) NOT NULL,
                "description" character varying(1000),
                "enabled" boolean NOT NULL DEFAULT true,
                "startsAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "endsAt" TIMESTAMP WITH TIME ZONE,
                "multiplier" numeric(6, 2) NOT NULL DEFAULT 1.0,
                "bonusPoints" integer NOT NULL DEFAULT 0,
                "priority" integer NOT NULL DEFAULT 0,
                "conditions" jsonb NOT NULL DEFAULT '{}'::jsonb,
                CONSTRAINT "PK_points_campaign" PRIMARY KEY ("id")
            )
        `)
        // Lookup index for the spend-time hot path: scan enabled
        // campaigns for a project, ordered by priority for tie-breaks.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_points_campaign_project_window"
            ON "points_campaign" ("projectId", "enabled", "startsAt", "endsAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_points_campaign_project_window"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "points_campaign"`)
    }
}
