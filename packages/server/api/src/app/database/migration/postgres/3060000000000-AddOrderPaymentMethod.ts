import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Payment-method tracking on orders.
 *
 * Adds two nullable columns to `order`:
 *   - paymentMethod — text. Mirrors InvoicePaymentMethod enum values
 *     (cash / check / wire / card / ach / stripe / other). Stored as
 *     text rather than a Postgres enum so the value set can evolve
 *     without a migration.
 *   - paymentNote — text. Free-form reference number, check number,
 *     wire confirmation, etc.
 *
 * Both nullable; existing PAID orders stay paid without any method
 * recorded (operator can backfill via mark-paid if they care).
 *
 * Table name reminder: it's `order` (matches the entity's `name:`
 * field), not `commerce_order`. The quoted form is required because
 * `order` is a reserved word in SQL.
 */
export class AddOrderPaymentMethod3060000000000 implements MigrationInterface {
    name = 'AddOrderPaymentMethod3060000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "paymentMethod" text
        `)
        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "paymentNote" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "paymentNote"
        `)
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "paymentMethod"
        `)
    }
}
