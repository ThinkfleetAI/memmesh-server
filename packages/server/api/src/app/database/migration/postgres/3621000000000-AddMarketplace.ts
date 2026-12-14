import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * MR-14 — the seller side of the marketplace.
 *
 *   marketplace_settings  platform economics (take rate), super-admin owned
 *   seller_account        the seller's Stripe Connect (Express) wallet
 *   payout                one settlement per seller per period — the money audit trail
 *   brain_call_ledger     our durable per-brain call count (revenue attribution)
 *   brain_subscription    a buyer's subscription to a brain (SUBSCRIPTION/HYBRID)
 *
 * Plus pricing on `brain`. Existing brains default to FREE, which preserves
 * today's behaviour exactly: nothing that is free becomes paid by this migration.
 */
export class AddMarketplace3621000000000 implements MigrationInterface {
    name = 'AddMarketplace3621000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE "marketplace_settings" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "takeRateBps" integer NOT NULL DEFAULT 2000,
        "minPayoutCents" integer NOT NULL DEFAULT 2500,
        "payoutsEnabled" boolean NOT NULL DEFAULT false,
        "currency" character varying NOT NULL DEFAULT 'usd',
        CONSTRAINT "PK_marketplace_settings_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_marketplace_settings_take_rate" CHECK ("takeRateBps" >= 0 AND "takeRateBps" <= 10000)
      )
    `)

        await queryRunner.query(`
      CREATE TABLE "seller_account" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "projectId" character varying(21) NOT NULL,
        "stripeAccountId" character varying NOT NULL,
        "status" character varying NOT NULL,
        "chargesEnabled" boolean NOT NULL DEFAULT false,
        "payoutsEnabled" boolean NOT NULL DEFAULT false,
        "detailsSubmitted" boolean NOT NULL DEFAULT false,
        "country" character varying,
        "pendingBalanceCents" integer NOT NULL DEFAULT 0,
        "lifetimePaidCents" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_seller_account_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`CREATE UNIQUE INDEX "seller_account_project_id" ON "seller_account" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "seller_account_stripe_account_id" ON "seller_account" ("stripeAccountId")`)
        await queryRunner.query(`
      ALTER TABLE "seller_account"
      ADD CONSTRAINT "FK_seller_account_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `)

        await queryRunner.query(`
      CREATE TABLE "payout" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "projectId" character varying(21) NOT NULL,
        "periodStart" TIMESTAMP WITH TIME ZONE NOT NULL,
        "periodEnd" TIMESTAMP WITH TIME ZONE NOT NULL,
        "grossCents" integer NOT NULL,
        "platformFeeCents" integer NOT NULL,
        "netCents" integer NOT NULL,
        "takeRateBps" integer NOT NULL,
        "currency" character varying NOT NULL,
        "status" character varying NOT NULL,
        "stripeTransferId" character varying,
        "failureReason" character varying,
        "lineItems" jsonb NOT NULL DEFAULT '[]'::jsonb,
        CONSTRAINT "PK_payout_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`CREATE INDEX "payout_project_id" ON "payout" ("projectId")`)
        // Idempotency guard: settling the same seller+period twice must fail,
        // not double-pay.
        await queryRunner.query(`CREATE UNIQUE INDEX "payout_project_id_period_start" ON "payout" ("projectId", "periodStart")`)
        await queryRunner.query(`
      ALTER TABLE "payout"
      ADD CONSTRAINT "FK_payout_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `)

        await queryRunner.query(`
      CREATE TABLE "brain_call_ledger" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "brainId" character varying(21) NOT NULL,
        "sellerProjectId" character varying(21) NOT NULL,
        "buyerProjectId" character varying(21) NOT NULL,
        "day" TIMESTAMP WITH TIME ZONE NOT NULL,
        "calls" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_brain_call_ledger_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_call_ledger_brain_buyer_day" ON "brain_call_ledger" ("brainId", "buyerProjectId", "day")`)
        await queryRunner.query(`CREATE INDEX "brain_call_ledger_seller_day" ON "brain_call_ledger" ("sellerProjectId", "day")`)
        await queryRunner.query(`
      ALTER TABLE "brain_call_ledger"
      ADD CONSTRAINT "FK_brain_call_ledger_brain" FOREIGN KEY ("brainId") REFERENCES "brain"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `)

        await queryRunner.query(`
      CREATE TABLE "brain_subscription" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "brainId" character varying(21) NOT NULL,
        "sellerProjectId" character varying(21) NOT NULL,
        "buyerProjectId" character varying(21) NOT NULL,
        "active" boolean NOT NULL DEFAULT true,
        "canceledAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_brain_subscription_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_subscription_brain_buyer" ON "brain_subscription" ("brainId", "buyerProjectId")`)
        await queryRunner.query(`CREATE INDEX "brain_subscription_seller" ON "brain_subscription" ("sellerProjectId")`)
        await queryRunner.query(`
      ALTER TABLE "brain_subscription"
      ADD CONSTRAINT "FK_brain_subscription_brain" FOREIGN KEY ("brainId") REFERENCES "brain"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `)

        // Pricing on the brain itself. Default FREE → existing brains are
        // untouched in behaviour.
        await queryRunner.query(`
      ALTER TABLE "brain"
        ADD COLUMN "pricingModel" character varying NOT NULL DEFAULT 'FREE',
        ADD COLUMN "pricePerCallMicros" integer,
        ADD COLUMN "monthlyPriceCents" integer,
        ADD CONSTRAINT "CHK_brain_price_per_call_non_negative" CHECK ("pricePerCallMicros" IS NULL OR "pricePerCallMicros" >= 0),
        ADD CONSTRAINT "CHK_brain_monthly_price_non_negative" CHECK ("monthlyPriceCents" IS NULL OR "monthlyPriceCents" >= 0)
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain"
        DROP CONSTRAINT "CHK_brain_monthly_price_non_negative",
        DROP CONSTRAINT "CHK_brain_price_per_call_non_negative",
        DROP COLUMN "monthlyPriceCents",
        DROP COLUMN "pricePerCallMicros",
        DROP COLUMN "pricingModel"
    `)
        await queryRunner.query(`ALTER TABLE "brain_subscription" DROP CONSTRAINT "FK_brain_subscription_brain"`)
        await queryRunner.query(`DROP TABLE "brain_subscription"`)
        await queryRunner.query(`ALTER TABLE "brain_call_ledger" DROP CONSTRAINT "FK_brain_call_ledger_brain"`)
        await queryRunner.query(`DROP TABLE "brain_call_ledger"`)
        await queryRunner.query(`ALTER TABLE "payout" DROP CONSTRAINT "FK_payout_project"`)
        await queryRunner.query(`DROP TABLE "payout"`)
        await queryRunner.query(`ALTER TABLE "seller_account" DROP CONSTRAINT "FK_seller_account_project"`)
        await queryRunner.query(`DROP TABLE "seller_account"`)
        await queryRunner.query(`DROP TABLE "marketplace_settings"`)
    }
}
