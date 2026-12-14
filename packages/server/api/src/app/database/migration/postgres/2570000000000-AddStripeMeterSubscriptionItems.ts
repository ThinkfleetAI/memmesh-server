import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Stripe metering — usage-based billing per platform.
 *
 * `stripeMeterSubscriptionItems` is a jsonb map of meter_name → subscription_item_id:
 *   { "voice_minutes": "si_abc...", "chatbot_messages": "si_xyz..." }
 *
 * Empty map (or missing entry for a meter) = metering inactive for that
 * meter on that platform. Meter event calls become no-ops, so existing
 * customers without metering set up continue working as-is until their
 * subscription includes a metered price.
 */
export class AddStripeMeterSubscriptionItems2570000000000 implements MigrationInterface {
    name = 'AddStripeMeterSubscriptionItems2570000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "stripeMeterSubscriptionItems" jsonb`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "stripeMeterSubscriptionItems"`,
        )
    }
}
