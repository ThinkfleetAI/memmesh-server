import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddNewPlanLimits1788000000000 implements MigrationInterface {
    name = 'AddNewPlanLimits1788000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add missing mcpToolsLimit + new limit columns to flobyte_platform_plan
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "mcpToolsLimit" integer,
            ADD COLUMN IF NOT EXISTS "agentsLimit" integer,
            ADD COLUMN IF NOT EXISTS "chatbotsLimit" integer,
            ADD COLUMN IF NOT EXISTS "knowledgeBaseDocumentsLimit" integer,
            ADD COLUMN IF NOT EXISTS "scheduledTasksLimit" integer,
            ADD COLUMN IF NOT EXISTS "channelsLimit" integer
        `)

        // Add new limit columns to flobyte_plan_definition
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "agentsLimit" integer,
            ADD COLUMN IF NOT EXISTS "chatbotsLimit" integer,
            ADD COLUMN IF NOT EXISTS "knowledgeBaseDocumentsLimit" integer,
            ADD COLUMN IF NOT EXISTS "scheduledTasksLimit" integer,
            ADD COLUMN IF NOT EXISTS "channelsLimit" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "mcpToolsLimit",
            DROP COLUMN IF EXISTS "agentsLimit",
            DROP COLUMN IF EXISTS "chatbotsLimit",
            DROP COLUMN IF EXISTS "knowledgeBaseDocumentsLimit",
            DROP COLUMN IF EXISTS "scheduledTasksLimit",
            DROP COLUMN IF EXISTS "channelsLimit"
        `)

        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "agentsLimit",
            DROP COLUMN IF EXISTS "chatbotsLimit",
            DROP COLUMN IF EXISTS "knowledgeBaseDocumentsLimit",
            DROP COLUMN IF EXISTS "scheduledTasksLimit",
            DROP COLUMN IF EXISTS "channelsLimit"
        `)
    }
}
