import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Single optional "follow up by" date per customer. When set + in the
 * past, the Kanban card flags as overdue (amber border + days-overdue
 * label). Lightweight alternative to a full task system — keeps the
 * CRM intentionally simple.
 */
export class AddCustomerFollowUpBy2630000000000 implements MigrationInterface {
    name = 'AddCustomerFollowUpBy2630000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "customer" ADD COLUMN IF NOT EXISTS "followUpBy" TIMESTAMP WITH TIME ZONE`,
        )
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "idx_customer_project_followup" ON "customer" ("projectId", "followUpBy")`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_project_followup"`)
        await queryRunner.query(`ALTER TABLE "customer" DROP COLUMN IF EXISTS "followUpBy"`)
    }
}
