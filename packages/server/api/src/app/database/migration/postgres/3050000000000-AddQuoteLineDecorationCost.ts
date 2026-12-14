import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-line decoration cost on quotes (wholesale slice 6).
 *
 * Adds two nullable columns to `quote_line_item`:
 *   - decorationCostCents — per-unit cost of customization / value-add
 *     work on this line (screen-printing labor, finishing, assembly,
 *     etc.). Cents.
 *   - customizationMarkupPctSnapshot — % applied to decoration cost at
 *     line-add time. Snapshotted so the operator's later change to the
 *     project default doesn't retroactively reprice sent quotes.
 *     numeric(7,2) to match the per-product markup columns from 3020.
 *
 * Both nullable; existing lines have no decoration component and stay
 * priced exactly as before (lineSubtotalCents = qty × unitPriceCents).
 *
 * Reminder for future migrations: the table is `quote_line_item`
 * (matches the entity's `name:` field), not `commerce_quote_line_item`.
 */
export class AddQuoteLineDecorationCost3050000000000 implements MigrationInterface {
    name = 'AddQuoteLineDecorationCost3050000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "quote_line_item"
            ADD COLUMN IF NOT EXISTS "decorationCostCents" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "quote_line_item"
            ADD COLUMN IF NOT EXISTS "customizationMarkupPctSnapshot" numeric(7,2)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "quote_line_item" DROP COLUMN IF EXISTS "customizationMarkupPctSnapshot"
        `)
        await queryRunner.query(`
            ALTER TABLE "quote_line_item" DROP COLUMN IF EXISTS "decorationCostCents"
        `)
    }
}
