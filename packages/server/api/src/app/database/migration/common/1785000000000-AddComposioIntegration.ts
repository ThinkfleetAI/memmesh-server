import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddComposioIntegration1785000000000 implements MigrationInterface {
    name = 'AddComposioIntegration1785000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "composio_integration" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" VARCHAR(21) NOT NULL,
                "platformId" VARCHAR(21) NOT NULL,
                "composioSlug" VARCHAR(255) NOT NULL,
                "composioAccountId" VARCHAR(255) NOT NULL,
                "displayName" VARCHAR(255) NOT NULL,
                "composioAppName" VARCHAR(255) NOT NULL,
                "composioLogo" TEXT,
                "status" VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
                CONSTRAINT "pk_composio_integration" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_composio_integration_project_id"
            ON "composio_integration" ("projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_composio_integration_project_slug"
            ON "composio_integration" ("projectId", "composioSlug")
        `)

        // Add Composio fields to chatbot_tool
        await queryRunner.query(`
            ALTER TABLE "chatbot_tool"
            ADD COLUMN IF NOT EXISTS "composioIntegrationId" VARCHAR(21)
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_tool"
            ADD COLUMN IF NOT EXISTS "composioActionId" VARCHAR(255)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot_tool" DROP COLUMN IF EXISTS "composioActionId"`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" DROP COLUMN IF EXISTS "composioIntegrationId"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_composio_integration_project_slug"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_composio_integration_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "composio_integration"`)
    }
}
