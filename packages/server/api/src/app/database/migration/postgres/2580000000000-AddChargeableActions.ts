import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Single source of truth for "what does this cost the customer?"
 *
 * Every billable action on the platform — Twilio passthroughs (A2P fees,
 * phone number rentals, SMS sends, voice minutes), our own services
 * (lead-gen credits, identity verifications, branded calls), and any
 * future chargeable thing — gets one row here.
 *
 * vendorCostCents is what the vendor charges us; retailCostCents is what
 * we charge the operator. The diff is our markup. UI surfaces the retail
 * price in pre-action confirmation modals so operators never get a
 * surprise charge.
 *
 * `unit` distinguishes one_time fees (A2P brand reg) from monthly
 * subscriptions (campaign monthly fee, phone number rental) from
 * per-event meters (SMS sends, voice minutes). Stripe price/meter ids
 * are nullable because some chargeables are billed inline (one-time
 * invoice) rather than via subscription.
 */
export class AddChargeableActions2580000000000 implements MigrationInterface {
    name = 'AddChargeableActions2580000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "chargeable_action" (
                "slug" varchar(100) NOT NULL,
                "displayName" varchar(255) NOT NULL,
                "description" text,
                "category" varchar(50) NOT NULL,
                "unit" varchar(20) NOT NULL,
                "vendorCostCents" integer NOT NULL DEFAULT 0,
                "retailCostCents" integer NOT NULL DEFAULT 0,
                "stripePriceId" varchar(255),
                "stripeMeterEventName" varchar(100),
                "enabled" boolean NOT NULL DEFAULT true,
                "metadata" jsonb DEFAULT '{}',
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_chargeable_action" PRIMARY KEY ("slug")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chargeable_action_category" ON "chargeable_action" ("category")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chargeable_action_enabled" ON "chargeable_action" ("enabled")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "chargeable_action"`)
    }
}
