import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce hub — per-project sales-channel connections (slice 5a).
 *
 * Adds `commerce_platform_connection` storing operator-supplied
 * credentials for external platforms (Shopify in v1; Woo / BigCommerce
 * land in slice 6 with the same row shape and a different `credentials`
 * JSONB body).
 *
 * Distinct from the existing `app_connection` table because commerce
 * pushes happen outside flow runs and want their own status /
 * validation lifecycle. Credentials are stored as raw JSONB; encryption
 * at rest is a future hardening step.
 */
export class AddCommercePlatformConnections3000000000000 implements MigrationInterface {
    name = 'AddCommercePlatformConnections3000000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "commerce_platform_connection" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "platform" varchar(24) NOT NULL,
                "displayName" varchar(255) NOT NULL,
                "credentials" jsonb NOT NULL DEFAULT '{}',
                "status" varchar(16) NOT NULL DEFAULT 'connected',
                "lastValidatedAt" TIMESTAMP WITH TIME ZONE,
                "lastError" text,
                "metadata" jsonb,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_commerce_platform_connection" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_commerce_conn_project_platform"
            ON "commerce_platform_connection" ("projectId", "platform")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_commerce_conn_project_platform_name"
            ON "commerce_platform_connection" ("projectId", "platform", "displayName")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "commerce_platform_connection"`)
    }
}
