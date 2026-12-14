import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddLicenseExpiresAtToFloBytePlan1793000000000 implements MigrationInterface {
    name = 'AddLicenseExpiresAtToFloBytePlan1793000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "licenseExpiresAt" character varying
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "licenseExpiresAt"
        `)
    }
}
