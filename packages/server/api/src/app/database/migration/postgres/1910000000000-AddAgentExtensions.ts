import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentExtensions1910000000000 implements MigrationInterface {
    name = 'AddAgentExtensions1910000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_extension" (
                "id" VARCHAR(21) PRIMARY KEY,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "name" VARCHAR(255) NOT NULL,
                "displayName" VARCHAR(255) NOT NULL,
                "description" TEXT NOT NULL,
                "version" VARCHAR(50) NOT NULL,
                "authors" TEXT[] NOT NULL DEFAULT '{}',
                "logoUrl" VARCHAR(512),
                "category" VARCHAR(50) NOT NULL,
                "hooks" TEXT[] NOT NULL DEFAULT '{}',
                "configSchema" JSONB,
                "platformId" VARCHAR(21),
                "projectUsage" INTEGER NOT NULL DEFAULT 0,
                "isBuiltIn" BOOLEAN NOT NULL DEFAULT FALSE,
                "packageType" VARCHAR(20) NOT NULL DEFAULT 'BUILT_IN',
                "archiveId" VARCHAR(21),
                UNIQUE("name", "version", "platformId")
            )
        `)
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_extension_install" (
                "id" VARCHAR(21) PRIMARY KEY,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "extensionId" VARCHAR(21) NOT NULL REFERENCES "agent_extension"("id") ON DELETE CASCADE,
                "chatbotId" VARCHAR(21) NOT NULL REFERENCES "chatbot"("id") ON DELETE CASCADE,
                "projectId" VARCHAR(21) NOT NULL,
                "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
                "config" JSONB,
                "priority" INTEGER NOT NULL DEFAULT 100,
                UNIQUE("extensionId", "chatbotId")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_extension_name" ON "agent_extension"("name")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_extension_category" ON "agent_extension"("category")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_extension_platform" ON "agent_extension"("platformId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_ext_install_chatbot" ON "agent_extension_install"("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_ext_install_project" ON "agent_extension_install"("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_extension_install"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_extension"`)
    }
}
