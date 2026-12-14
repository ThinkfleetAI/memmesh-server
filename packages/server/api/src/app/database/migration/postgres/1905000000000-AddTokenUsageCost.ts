import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddTokenUsageCost1905000000000 implements MigrationInterface {
    name = 'AddTokenUsageCost1905000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "inputTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "outputTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "totalTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "estimatedCostUsd" DOUBLE PRECISION DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "modelUsed" VARCHAR(100) NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_conversation"
            ADD COLUMN IF NOT EXISTS "inputTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_conversation"
            ADD COLUMN IF NOT EXISTS "outputTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_conversation"
            ADD COLUMN IF NOT EXISTS "totalTokens" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_conversation"
            ADD COLUMN IF NOT EXISTS "estimatedCostUsd" DOUBLE PRECISION DEFAULT 0 NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "estimatedCostUsd"`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "totalTokens"`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "outputTokens"`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "inputTokens"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "modelUsed"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "estimatedCostUsd"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "totalTokens"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "outputTokens"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "inputTokens"`)
    }
}
