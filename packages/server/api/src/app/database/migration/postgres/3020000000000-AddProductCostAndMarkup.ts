import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Wholesale → resell pipeline foundation (slice 1).
 *
 * Adds cost basis + markup percentages to `product` so the
 * operator can record what they paid for a unit and have the platform
 * compute a suggested retail. Generic across verticals — `markupPct`
 * is the primary markup (apparel garment markup for print shops,
 * substrate markup for makers, etc.) and `customizationMarkupPct` is
 * the secondary markup on value-add work (decoration, assembly).
 *
 * All three columns are nullable: existing products carry forward as
 * "no cost recorded" and the pricing/markup UI hides the math until
 * the operator backfills.
 *
 * `costCents` is integer-cents to match the rest of the money columns.
 * `markupPct` columns use `numeric(7,2)` to allow fractional percent
 * (e.g. 33.33%) while staying compact — 99999.99% is more headroom
 * than any operator will ever need.
 */
export class AddProductCostAndMarkup3020000000000 implements MigrationInterface {
    name = 'AddProductCostAndMarkup3020000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "product"
            ADD COLUMN IF NOT EXISTS "costCents" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "product"
            ADD COLUMN IF NOT EXISTS "markupPct" numeric(7,2)
        `)
        await queryRunner.query(`
            ALTER TABLE "product"
            ADD COLUMN IF NOT EXISTS "customizationMarkupPct" numeric(7,2)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "product" DROP COLUMN IF EXISTS "customizationMarkupPct"
        `)
        await queryRunner.query(`
            ALTER TABLE "product" DROP COLUMN IF EXISTS "markupPct"
        `)
        await queryRunner.query(`
            ALTER TABLE "product" DROP COLUMN IF EXISTS "costCents"
        `)
    }
}
