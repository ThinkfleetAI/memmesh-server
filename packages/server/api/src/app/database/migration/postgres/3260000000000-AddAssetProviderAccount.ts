import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-project stock-asset-provider accounts. Operators can bring their own
 * paid Pexels / Unsplash / Envato / Adobe Stock / Shutterstock subscriptions
 * and the platform's cross-provider search will use them — instead of (or
 * in addition to) the platform-level system-prop credentials.
 *
 * Credentials are stored as an encrypted JSON blob (`credentialsCipher`)
 * because per-provider auth shapes differ. Adapter knows how to interpret
 * its provider's payload.
 */
export class AddAssetProviderAccount3260000000000 implements MigrationInterface {
    name = 'AddAssetProviderAccount3260000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "asset_provider_account" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "provider" character varying(40) NOT NULL,
                "label" character varying(80) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "credentialsCipher" text NOT NULL,
                "lastVerifiedAt" TIMESTAMP WITH TIME ZONE,
                "createdById" character varying(21),
                CONSTRAINT "PK_asset_provider_account" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_provider_account_project"
            ON "asset_provider_account" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_asset_provider_account_project_provider"
            ON "asset_provider_account" ("projectId", "provider")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_provider_account_project_provider"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_asset_provider_account_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "asset_provider_account"`)
    }
}
