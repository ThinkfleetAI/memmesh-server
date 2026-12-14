import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Operator-only internal note on orders.
 *
 * Adds a nullable text column `internalNote` to the `order` table.
 * Distinct from `customerNote` (visible to the customer on the
 * acceptance/order page) and `cancellationReason` (audit trail) —
 * this one is private operator memory: "called Tuesday, said they'd
 * pay Friday", "rush — needs to be in hands by Sat", etc.
 *
 * Nullable + no backfill — existing orders simply have null until an
 * operator types one.
 */
export class AddOrderInternalNote3070000000000 implements MigrationInterface {
    name = 'AddOrderInternalNote3070000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "internalNote" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "internalNote"
        `)
    }
}
