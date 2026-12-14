import { MigrationInterface, QueryRunner } from 'typeorm'

export class A2pFieldsAndFees1804000000000 implements MigrationInterface {
    name = 'A2pFieldsAndFees1804000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Widen companyType for longer Twilio values (e.g. 'Limited Liability Corporation')
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            ALTER COLUMN "companyType" TYPE VARCHAR(48)
        `)

        // Add new columns
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            ADD COLUMN IF NOT EXISTS "isPublicCompany" BOOLEAN DEFAULT false,
            ADD COLUMN IF NOT EXISTS "businessRegistrationIdentifier" VARCHAR(10) DEFAULT 'EIN',
            ADD COLUMN IF NOT EXISTS "brandContactEmail" VARCHAR(256)
        `)

        // Migrate old enum values to Twilio-accepted values
        await queryRunner.query(`
            UPDATE "a2p_brand_registration" SET "companyType" = 'Corporation', "isPublicCompany" = true WHERE "companyType" = 'PUBLIC'
        `)
        await queryRunner.query(`
            UPDATE "a2p_brand_registration" SET "companyType" = 'Corporation' WHERE "companyType" = 'PRIVATE'
        `)
        await queryRunner.query(`
            UPDATE "a2p_brand_registration" SET "companyType" = 'Non-profit Corporation' WHERE "companyType" = 'NON_PROFIT'
        `)
        await queryRunner.query(`
            UPDATE "a2p_brand_registration" SET "companyType" = 'Corporation' WHERE "companyType" = 'GOVERNMENT'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            DROP COLUMN IF EXISTS "isPublicCompany",
            DROP COLUMN IF EXISTS "businessRegistrationIdentifier",
            DROP COLUMN IF EXISTS "brandContactEmail"
        `)
    }
}
