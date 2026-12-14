import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Asset usage / license audit trail.
 *
 * One row per stock asset that gets dropped into a content surface
 * (landing page, email template, thumbnail, etc.). Paid Phase-2
 * providers tie licensing to per-use accounting; free providers
 * don't strictly require it but we record uniformly so the audit
 * surface is the same across all providers.
 *
 * Indices:
 *   - (projectId, created)              — gallery / paginated list
 *   - (projectId, surface)              — "show all email-template uses"
 *   - (projectId, provider)             — "show all Pexels uses"
 *   - (projectId, surface, surfaceEntityId) — "show every asset used
 *     in this landing page"
 */
export class AddAssetUsage3270000000000 implements MigrationInterface {
    name = 'AddAssetUsage3270000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "asset_usage" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "provider" character varying(64) NOT NULL,
                "providerId" character varying(255) NOT NULL,
                "mediaType" character varying(32) NOT NULL,
                "assetUrl" character varying(2048) NOT NULL,
                "title" character varying(500),
                "creator" character varying(255),
                "license" character varying(64),
                "surface" character varying(64) NOT NULL,
                "surfaceEntityId" character varying(255),
                "usedByUserId" character varying(21),
                CONSTRAINT "PK_asset_usage" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_usage_project_created"
            ON "asset_usage" ("projectId", "created")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_usage_project_surface"
            ON "asset_usage" ("projectId", "surface")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_usage_project_provider"
            ON "asset_usage" ("projectId", "provider")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_usage_surface_entity"
            ON "asset_usage" ("projectId", "surface", "surfaceEntityId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_usage_surface_entity"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_usage_project_provider"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_usage_project_surface"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_usage_project_created"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "asset_usage"`)
    }
}
