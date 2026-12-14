import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `brandFeedback` (jsonb array of strings) to
 * `a2p_brand_registration`. Stores both Twilio TCR `brand_feedback`
 * category codes (TAX_ID, BUSINESS_NAME, ...) and flattened
 * TrustProduct evaluation messages so the UI can tell the operator
 * exactly which field to fix instead of just "General Error".
 */
export class AddA2pBrandFeedback3350000000000 implements MigrationInterface {
    name = 'AddA2pBrandFeedback3350000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            ADD COLUMN IF NOT EXISTS "brandFeedback" jsonb DEFAULT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "a2p_brand_registration" DROP COLUMN IF EXISTS "brandFeedback"`)
    }
}
