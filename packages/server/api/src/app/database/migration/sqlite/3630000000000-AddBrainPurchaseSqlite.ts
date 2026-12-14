import { MigrationInterface, QueryRunner } from 'typeorm'

/** MR-14b — buyer side. See the postgres migration for the rationale. */
export class AddBrainPurchaseSqlite3630000000000 implements MigrationInterface {
    name = 'AddBrainPurchaseSqlite3630000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "brain_subscription" ADD COLUMN "stripeSubscriptionId" varchar`)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "brain_subscription_stripe_subscription_id"
              ON "brain_subscription" ("stripeSubscriptionId")
              WHERE "stripeSubscriptionId" IS NOT NULL
        `)

        await queryRunner.query(`
            CREATE TABLE "brain_charge" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "buyerProjectId" varchar(21) NOT NULL,
                "periodStart" datetime NOT NULL,
                "periodEnd" datetime NOT NULL,
                "grossCents" integer NOT NULL,
                "currency" varchar NOT NULL,
                "status" varchar NOT NULL,
                "stripeInvoiceId" varchar,
                "failureReason" varchar,
                "lineItems" text NOT NULL DEFAULT ('[]'),
                CONSTRAINT "FK_brain_charge_project" FOREIGN KEY ("buyerProjectId") REFERENCES "project" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`CREATE INDEX "brain_charge_buyer_project_id" ON "brain_charge" ("buyerProjectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_charge_buyer_period" ON "brain_charge" ("buyerProjectId", "periodStart")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "brain_charge"`)
        await queryRunner.query(`DROP INDEX "brain_subscription_stripe_subscription_id"`)
        await queryRunner.query(`ALTER TABLE "brain_subscription" DROP COLUMN "stripeSubscriptionId"`)
    }
}
