import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEnterpriseFeatures1960000000010 implements MigrationInterface {
    name = 'AddEnterpriseFeatures1960000000010'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // B4: Event signing — add signature column to audit events
        await queryRunner.query(`
            ALTER TABLE "flobyte_audit_event"
            ADD COLUMN IF NOT EXISTS "signature" character varying
        `)

        // B6: API key scoping — add permissions and projectIds columns
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN IF NOT EXISTS "permissions" text
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN IF NOT EXISTS "projectIds" text
        `)

        // B8: IP allowlisting — add ipAllowlist to platform
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "ipAllowlist" text
        `)

        // B11: OAuth provider feature flag — add oauthProvider to platform
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "oauthProvider" character varying DEFAULT 'composio'
        `)

        // B9: MFA — add mfaSecret and mfaEnabled to user table
        await queryRunner.query(`
            ALTER TABLE "user"
            ADD COLUMN IF NOT EXISTS "mfaSecret" character varying
        `)
        await queryRunner.query(`
            ALTER TABLE "user"
            ADD COLUMN IF NOT EXISTS "mfaEnabled" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN IF EXISTS "mfaEnabled"`)
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN IF EXISTS "mfaSecret"`)
        await queryRunner.query(`ALTER TABLE "platform" DROP COLUMN IF EXISTS "oauthProvider"`)
        await queryRunner.query(`ALTER TABLE "platform" DROP COLUMN IF EXISTS "ipAllowlist"`)
        await queryRunner.query(`ALTER TABLE "flobyte_api_key" DROP COLUMN IF EXISTS "projectIds"`)
        await queryRunner.query(`ALTER TABLE "flobyte_api_key" DROP COLUMN IF EXISTS "permissions"`)
        await queryRunner.query(`ALTER TABLE "flobyte_audit_event" DROP COLUMN IF EXISTS "signature"`)
    }
}
