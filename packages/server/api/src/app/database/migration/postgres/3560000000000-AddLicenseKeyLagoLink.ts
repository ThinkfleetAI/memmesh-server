import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Link license_key rows to the Lago subscription that issued them.
 *
 * Enables:
 *   - Webhook-driven license issuance: on `subscription.started` for plans
 *     with the `memory.on_device` entitlement, we mint a license tied to
 *     that subscription's external_id.
 *   - Yearly renewal: on `subscription.subscription_billing` (anniversary
 *     billing event), we extend the linked key's expiresAt.
 *   - Auto-revocation: on `subscription.terminated`, the linked key is
 *     revoked at the next validate-key call.
 *
 * Nullable because keys created via the legacy super-admin /codes path are
 * not Lago-managed (e.g. internal QA, dev installs).
 */
export class AddLicenseKeyLagoLink3560000000000 implements MigrationInterface {
    name = 'AddLicenseKeyLagoLink3560000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "license_key"
              ADD COLUMN IF NOT EXISTS "lagoSubscriptionId" varchar(255) NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_license_key_lago_sub"
              ON "license_key" ("lagoSubscriptionId")
              WHERE "lagoSubscriptionId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_license_key_lago_sub"`)
        await queryRunner.query(`
            ALTER TABLE "license_key" DROP COLUMN IF EXISTS "lagoSubscriptionId"
        `)
    }
}
