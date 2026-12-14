import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProactiveDashboard1950000000000 implements MigrationInterface {
    name = 'AddProactiveDashboard1950000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "dashboard_config" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "onboardingStatus" character varying NOT NULL DEFAULT 'NOT_STARTED',
                "onboardingAnswers" jsonb,
                "layout" jsonb NOT NULL DEFAULT '[]',
                "autoAdjustEnabled" boolean NOT NULL DEFAULT true,
                "lastSuggestedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_dashboard_config" PRIMARY KEY ("id"),
                CONSTRAINT "uq_dashboard_config_project_user" UNIQUE ("projectId", "userId"),
                CONSTRAINT "fk_dashboard_config_project" FOREIGN KEY ("projectId")
                    REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`
            CREATE TABLE "dashboard_tile_cache" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "tileType" character varying NOT NULL,
                "tileConfigHash" character varying(64) NOT NULL,
                "data" jsonb NOT NULL,
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "pk_dashboard_tile_cache" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX "idx_dashboard_tile_cache_lookup"
            ON "dashboard_tile_cache" ("projectId", "userId", "tileType", "tileConfigHash")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_dashboard_tile_cache_lookup"')
        await queryRunner.query('DROP TABLE IF EXISTS "dashboard_tile_cache"')
        await queryRunner.query('DROP TABLE IF EXISTS "dashboard_config"')
    }
}
