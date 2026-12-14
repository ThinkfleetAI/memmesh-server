import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * A PAID brain must never go dark because of the SELLER's plan tier.
 *
 * Buyers pay for access; their quality of service cannot depend on a third
 * party's subscription. So marketplace-served predictions are no longer capped
 * by the seller's bundle — instead we track them, and net the inference cost off
 * the seller's payout at settlement. The seller is being PAID for those calls,
 * so they can afford the COGS; the platform is made whole; nobody's brain
 * silently stops working mid-month.
 *
 *   brain_call_ledger.inferenceUnits   model spend the seller burned serving buyers
 *   marketplace_settings.inferenceCostPerUnitMicros   what one costs us
 *   marketplace_settings.minPricePerCallMicros              the seller price floor
 *
 * Both settings default to 0, so this migration changes no behaviour until an
 * operator sets a real cost.
 */
export class AddInferenceCost3640000000000 implements MigrationInterface {
    name = 'AddInferenceCost3640000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain_call_ledger"
        ADD COLUMN "inferenceUnits" integer NOT NULL DEFAULT 0
    `)
        await queryRunner.query(`
      ALTER TABLE "marketplace_settings"
        ADD COLUMN "inferenceCostPerUnitMicros" integer NOT NULL DEFAULT 0,
        ADD COLUMN "minPricePerCallMicros" integer NOT NULL DEFAULT 0
    `)
        await queryRunner.query(`
      ALTER TABLE "payout"
        ADD COLUMN "inferenceCostCents" integer NOT NULL DEFAULT 0
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payout" DROP COLUMN "inferenceCostCents"`)
        await queryRunner.query(`
      ALTER TABLE "marketplace_settings"
        DROP COLUMN "minPricePerCallMicros",
        DROP COLUMN "inferenceCostPerUnitMicros"
    `)
        await queryRunner.query(`ALTER TABLE "brain_call_ledger" DROP COLUMN "inferenceUnits"`)
    }
}
