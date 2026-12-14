import { MigrationInterface, QueryRunner } from 'typeorm'

/** Inference cost netting — see the postgres migration for the rationale. */
export class AddInferenceCostSqlite3640000000000 implements MigrationInterface {
    name = 'AddInferenceCostSqlite3640000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "brain_call_ledger" ADD COLUMN "inferenceUnits" integer NOT NULL DEFAULT (0)`)
        await queryRunner.query(`ALTER TABLE "marketplace_settings" ADD COLUMN "inferenceCostPerUnitMicros" integer NOT NULL DEFAULT (0)`)
        await queryRunner.query(`ALTER TABLE "marketplace_settings" ADD COLUMN "minPricePerCallMicros" integer NOT NULL DEFAULT (0)`)
        await queryRunner.query(`ALTER TABLE "payout" ADD COLUMN "inferenceCostCents" integer NOT NULL DEFAULT (0)`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payout" DROP COLUMN "inferenceCostCents"`)
        await queryRunner.query(`ALTER TABLE "marketplace_settings" DROP COLUMN "minPricePerCallMicros"`)
        await queryRunner.query(`ALTER TABLE "marketplace_settings" DROP COLUMN "inferenceCostPerUnitMicros"`)
        await queryRunner.query(`ALTER TABLE "brain_call_ledger" DROP COLUMN "inferenceUnits"`)
    }
}
