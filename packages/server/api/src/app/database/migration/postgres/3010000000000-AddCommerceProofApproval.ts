import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce hub — proof / decoration approval gate.
 *
 * Adds `requiresApproval` to the `quote` row so an operator can mark
 * "the customer must sign off on the proof before this order moves to
 * fulfillment." On accept, the order lands in the new AWAITING_APPROVAL
 * status (one of the existing varchar status values, no enum migration
 * needed) and tracks `proofApprovedAt` + `proofApprovedBy` once the
 * customer (via the public token link) or the operator (via an explicit
 * override) confirms the proof.
 *
 * Defaults: existing rows get `requiresApproval = false` so prior
 * orders aren't retroactively gated. Existing accepted-quote orders
 * stay in OPEN.
 *
 * NOTE: Table names are `quote` and `order` (matching the entity
 * definitions in `quote-entity.ts` and `order-entity.ts`) — not
 * `commerce_quote` / `commerce_order`. The "commerce_" prefix was a
 * mis-recollection in the original draft of this file; corrected
 * before this ever landed on a live database.
 */
export class AddCommerceProofApproval3010000000000 implements MigrationInterface {
    name = 'AddCommerceProofApproval3010000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "quote"
            ADD COLUMN IF NOT EXISTS "requiresApproval" boolean NOT NULL DEFAULT false
        `)

        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "requiresApproval" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "proofApprovedAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "order"
            ADD COLUMN IF NOT EXISTS "proofApprovedBy" varchar(16)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "proofApprovedBy"
        `)
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "proofApprovedAt"
        `)
        await queryRunner.query(`
            ALTER TABLE "order" DROP COLUMN IF EXISTS "requiresApproval"
        `)
        await queryRunner.query(`
            ALTER TABLE "quote" DROP COLUMN IF EXISTS "requiresApproval"
        `)
    }
}
