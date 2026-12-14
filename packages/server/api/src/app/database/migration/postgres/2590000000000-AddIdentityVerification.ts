import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Identity verification gate for outbound calling.
 *
 * Stores the Stripe Identity verification status per platform.
 * - identityVerifiedAt: timestamp the verification completed; NULL means
 *   not verified or pending. Outbound call endpoints check this is set.
 * - identityVerificationSessionId: the Stripe vs_xxx id, used to look up
 *   the session URL on retry and to correlate the webhook.
 */
export class AddIdentityVerification2590000000000 implements MigrationInterface {
    name = 'AddIdentityVerification2590000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "identityVerifiedAt" TIMESTAMP WITH TIME ZONE`,
        )
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "identityVerificationSessionId" varchar(255)`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "identityVerificationSessionId"`,
        )
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "identityVerifiedAt"`,
        )
    }
}
