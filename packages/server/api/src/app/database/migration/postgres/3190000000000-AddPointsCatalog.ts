import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards — RewardsCatalog. Adds:
 *   - `points_catalog_item` (per-project catalog of redeemable items)
 *
 * Redemption-time queries hit (projectId, enabled) for the customer-
 * facing list and (id) for the redemption guard. inventoryLimit
 * enforcement is app-layer (read inventoryRedeemed → compare → write
 * +1 in the same transaction) so no DB constraint needed for v1.
 */
export class AddPointsCatalog3190000000000 implements MigrationInterface {
    name = 'AddPointsCatalog3190000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "points_catalog_item" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "name" character varying(120) NOT NULL,
                "description" character varying(1000),
                "pointsCost" integer NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "kind" character varying(32) NOT NULL DEFAULT 'external',
                "inventoryLimit" integer,
                "inventoryRedeemed" integer NOT NULL DEFAULT 0,
                "requiredTierIds" jsonb,
                "imageUrl" character varying(500),
                "metadata" jsonb,
                CONSTRAINT "PK_points_catalog_item" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_points_catalog_project_enabled"
            ON "points_catalog_item" ("projectId", "enabled")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_points_catalog_project_enabled"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "points_catalog_item"`)
    }
}
