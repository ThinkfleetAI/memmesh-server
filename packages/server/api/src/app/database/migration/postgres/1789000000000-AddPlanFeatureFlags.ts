import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPlanFeatureFlags1789000000000 implements MigrationInterface {
    name = 'AddPlanFeatureFlags1789000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add feature flags for KB, MCP, Agents, Chatbots to flobyte_platform_plan
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "knowledgeBaseEnabled" boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS "mcpEnabled" boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS "agentsEnabled" boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS "chatbotsEnabled" boolean NOT NULL DEFAULT true
        `)

        // Add feature flags + mcpToolsLimit + isDefault to flobyte_plan_definition
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "mcpToolsLimit" integer,
            ADD COLUMN IF NOT EXISTS "isDefault" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "knowledgeBaseEnabled" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "mcpEnabled" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "agentsEnabled" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "chatbotsEnabled" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "knowledgeBaseEnabled",
            DROP COLUMN IF EXISTS "mcpEnabled",
            DROP COLUMN IF EXISTS "agentsEnabled",
            DROP COLUMN IF EXISTS "chatbotsEnabled"
        `)

        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "mcpToolsLimit",
            DROP COLUMN IF EXISTS "isDefault",
            DROP COLUMN IF EXISTS "knowledgeBaseEnabled",
            DROP COLUMN IF EXISTS "mcpEnabled",
            DROP COLUMN IF EXISTS "agentsEnabled",
            DROP COLUMN IF EXISTS "chatbotsEnabled"
        `)
    }
}
