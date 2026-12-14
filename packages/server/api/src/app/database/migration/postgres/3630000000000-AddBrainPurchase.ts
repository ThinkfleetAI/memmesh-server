import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * MR-14b — the buyer side.
 *
 *   brain_charge   what a BUYER owes for a period's metered usage. The mirror
 *                  of `payout`: both derive from `brain_call_ledger`, which is
 *                  what makes the books balance — we never pay a seller for a
 *                  call we didn't bill a buyer for.
 *
 * Plus `stripeSubscriptionId` on brain_subscription, for brains with a monthly
 * fee (metered-only brains have no Stripe subscription — usage is invoiced).
 */
export class AddBrainPurchase3630000000000 implements MigrationInterface {
    name = 'AddBrainPurchase3630000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain_subscription"
        ADD COLUMN "stripeSubscriptionId" character varying
    `)
        await queryRunner.query(`
      CREATE UNIQUE INDEX "brain_subscription_stripe_subscription_id"
        ON "brain_subscription" ("stripeSubscriptionId")
        WHERE "stripeSubscriptionId" IS NOT NULL
    `)

        await queryRunner.query(`
      CREATE TABLE "brain_charge" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "buyerProjectId" character varying(21) NOT NULL,
        "periodStart" TIMESTAMP WITH TIME ZONE NOT NULL,
        "periodEnd" TIMESTAMP WITH TIME ZONE NOT NULL,
        "grossCents" integer NOT NULL,
        "currency" character varying NOT NULL,
        "status" character varying NOT NULL,
        "stripeInvoiceId" character varying,
        "failureReason" character varying,
        "lineItems" jsonb NOT NULL DEFAULT '[]'::jsonb,
        CONSTRAINT "PK_brain_charge_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`CREATE INDEX "brain_charge_buyer_project_id" ON "brain_charge" ("buyerProjectId")`)
        // Same idempotency guard as payout: one charge per buyer per period, so
        // a re-run of settlement can't double-bill.
        await queryRunner.query(`CREATE UNIQUE INDEX "brain_charge_buyer_period" ON "brain_charge" ("buyerProjectId", "periodStart")`)
        await queryRunner.query(`
      ALTER TABLE "brain_charge"
      ADD CONSTRAINT "FK_brain_charge_project" FOREIGN KEY ("buyerProjectId") REFERENCES "project"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "brain_charge" DROP CONSTRAINT "FK_brain_charge_project"`)
        await queryRunner.query(`DROP TABLE "brain_charge"`)
        await queryRunner.query(`DROP INDEX "brain_subscription_stripe_subscription_id"`)
        await queryRunner.query(`ALTER TABLE "brain_subscription" DROP COLUMN "stripeSubscriptionId"`)
    }
}
