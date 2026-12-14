import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Make `locationId` nullable on the flow-canvas tables that carry it
 * (`flow`, `app_connection`).
 *
 * Why this exists
 * ---------------
 * memory.thinkfleet.ai was cloned from a location-scoped product, whose
 * migrations blanket-added a NOT NULL `locationId` column to many tables —
 * `flow` and `app_connection` among them. #4300 dropped the
 * `ensure_location_id()` BEFORE-INSERT trigger from those two tables, which
 * uncovered the raw column constraint beneath it:
 *
 *   null value in column "locationId" of relation "flow"
 *   violates not-null constraint   (23502)
 *
 * The restored Activepieces entities are project-scoped and have no
 * `locationId` field at all, so `flow.service.create()` inserts a row with no
 * `locationId` → the NOT NULL default rejects it. Locations are stripped, so
 * the column is vestigial; making it nullable lets project-scoped flow /
 * connection inserts succeed while leaving the (empty) column in place.
 *
 * Only `flow` and `app_connection` are touched — every other table with a
 * NOT NULL `locationId` (chatbot, clawdbot_*, knowledge_base, …) is genuinely
 * location-scoped and must keep the constraint.
 */
export class MakeLocationIdNullableOnFlowTables4310000000000 implements MigrationInterface {
    name = 'MakeLocationIdNullableOnFlowTables4310000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "flow" ALTER COLUMN "locationId" DROP NOT NULL`,
        )
        await queryRunner.query(
            `ALTER TABLE "app_connection" ALTER COLUMN "locationId" DROP NOT NULL`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Re-imposing NOT NULL would fail if any project-scoped rows exist with
        // a null locationId, so backfill an empty string first to keep `down`
        // reversible. (These columns are vestigial; the value is unused.)
        await queryRunner.query(
            `UPDATE "flow" SET "locationId" = '' WHERE "locationId" IS NULL`,
        )
        await queryRunner.query(
            `ALTER TABLE "flow" ALTER COLUMN "locationId" SET NOT NULL`,
        )
        await queryRunner.query(
            `UPDATE "app_connection" SET "locationId" = '' WHERE "locationId" IS NULL`,
        )
        await queryRunner.query(
            `ALTER TABLE "app_connection" ALTER COLUMN "locationId" SET NOT NULL`,
        )
    }
}
