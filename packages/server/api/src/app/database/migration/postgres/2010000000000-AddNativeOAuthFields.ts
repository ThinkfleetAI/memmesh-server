import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddNativeOAuthFields2010000000000 implements MigrationInterface {
    name = 'AddNativeOAuthFields2010000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add test status tracking to integration_config
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            ADD COLUMN IF NOT EXISTS "lastTestedAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            ADD COLUMN IF NOT EXISTS "lastTestStatus" varchar(16)
        `)
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            ADD COLUMN IF NOT EXISTS "lastTestError" text
        `)

        // Add native OAuth master switch to provider
        await queryRunner.query(`
            ALTER TABLE "provider"
            ADD COLUMN IF NOT EXISTS "nativeOAuthEnabled" boolean NOT NULL DEFAULT false
        `)

        // Add revoke URL to provider (from Nango's providers.yaml)
        await queryRunner.query(`
            ALTER TABLE "provider"
            ADD COLUMN IF NOT EXISTS "revokeUrl" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "provider" DROP COLUMN IF EXISTS "revokeUrl"`)
        await queryRunner.query(`ALTER TABLE "provider" DROP COLUMN IF EXISTS "nativeOAuthEnabled"`)
        await queryRunner.query(`ALTER TABLE "integration_config" DROP COLUMN IF EXISTS "lastTestError"`)
        await queryRunner.query(`ALTER TABLE "integration_config" DROP COLUMN IF EXISTS "lastTestStatus"`)
        await queryRunner.query(`ALTER TABLE "integration_config" DROP COLUMN IF EXISTS "lastTestedAt"`)
    }
}
