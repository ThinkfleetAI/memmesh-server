import { MigrationInterface, QueryRunner } from 'typeorm'

/** MR-14 — marketplace seller side. See the postgres migration for the rationale. */
export class AddMarketplaceSqlite3621000000000 implements MigrationInterface {
    name = 'AddMarketplaceSqlite3621000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "marketplace_settings" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "takeRateBps" integer NOT NULL DEFAULT (2000),
                "minPayoutCents" integer NOT NULL DEFAULT (2500),
                "payoutsEnabled" boolean NOT NULL DEFAULT (0),
                "currency" varchar NOT NULL DEFAULT ('usd'),
                CONSTRAINT "CHK_marketplace_settings_take_rate" CHECK ("takeRateBps" >= 0 AND "takeRateBps" <= 10000)
            )
        `)

        await queryRunner.query(`
            CREATE TABLE "seller_account" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "stripeAccountId" varchar NOT NULL,
                "status" varchar NOT NULL,
                "chargesEnabled" boolean NOT NULL DEFAULT (0),
                "payoutsEnabled" boolean NOT NULL DEFAULT (0),
                "detailsSubmitted" boolean NOT NULL DEFAULT (0),
                "country" varchar,
                "pendingBalanceCents" integer NOT NULL DEFAULT (0),
                "lifetimePaidCents" integer NOT NULL DEFAULT (0),
                CONSTRAINT "FK_seller_account_project" FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX "seller_account_project_id" ON "seller_account" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "seller_account_stripe_account_id" ON "seller_account" ("stripeAccountId")`)

        await queryRunner.query(`
            CREATE TABLE "payout" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "periodStart" datetime NOT NULL,
                "periodEnd" datetime NOT NULL,
                "grossCents" integer NOT NULL,
                "platformFeeCents" integer NOT NULL,
                "netCents" integer NOT NULL,
                "takeRateBps" integer NOT NULL,
                "currency" varchar NOT NULL,
                "status" varchar NOT NULL,
                "stripeTransferId" varchar,
                "failureReason" varchar,
                "lineItems" text NOT NULL DEFAULT ('[]'),
                CONSTRAINT "FK_payout_project" FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`CREATE INDEX "payout_project_id" ON "payout" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "payout_project_id_period_start" ON "payout" ("projectId", "periodStart")`)

        await queryRunner.query(`
            CREATE TABLE "brain_call_ledger" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "brainId" varchar(21) NOT NULL,
                "sellerProjectId" varchar(21) NOT NULL,
                "buyerProjectId" varchar(21) NOT NULL,
                "day" datetime NOT NULL,
                "calls" integer NOT NULL DEFAULT (0),
                CONSTRAINT "FK_brain_call_ledger_brain" FOREIGN KEY ("brainId") REFERENCES "brain" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_call_ledger_brain_buyer_day" ON "brain_call_ledger" ("brainId", "buyerProjectId", "day")`)
        await queryRunner.query(`CREATE INDEX "brain_call_ledger_seller_day" ON "brain_call_ledger" ("sellerProjectId", "day")`)

        await queryRunner.query(`
            CREATE TABLE "brain_subscription" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "brainId" varchar(21) NOT NULL,
                "sellerProjectId" varchar(21) NOT NULL,
                "buyerProjectId" varchar(21) NOT NULL,
                "active" boolean NOT NULL DEFAULT (1),
                "canceledAt" datetime,
                CONSTRAINT "FK_brain_subscription_brain" FOREIGN KEY ("brainId") REFERENCES "brain" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_subscription_brain_buyer" ON "brain_subscription" ("brainId", "buyerProjectId")`)
        await queryRunner.query(`CREATE INDEX "brain_subscription_seller" ON "brain_subscription" ("sellerProjectId")`)

        await queryRunner.query(`ALTER TABLE "brain" ADD COLUMN "pricingModel" varchar NOT NULL DEFAULT ('FREE')`)
        await queryRunner.query(`ALTER TABLE "brain" ADD COLUMN "pricePerCallMicros" integer`)
        await queryRunner.query(`ALTER TABLE "brain" ADD COLUMN "monthlyPriceCents" integer`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "brain" DROP COLUMN "monthlyPriceCents"`)
        await queryRunner.query(`ALTER TABLE "brain" DROP COLUMN "pricePerCallMicros"`)
        await queryRunner.query(`ALTER TABLE "brain" DROP COLUMN "pricingModel"`)
        await queryRunner.query(`DROP TABLE "brain_subscription"`)
        await queryRunner.query(`DROP TABLE "brain_call_ledger"`)
        await queryRunner.query(`DROP TABLE "payout"`)
        await queryRunner.query(`DROP TABLE "seller_account"`)
        await queryRunner.query(`DROP TABLE "marketplace_settings"`)
    }
}
