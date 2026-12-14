import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkspaceProviderConfig1840000000001 implements MigrationInterface {
    name = 'AddWorkspaceProviderConfig1840000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Rename Claude-specific columns to generic provider columns
        await queryRunner.query(`
            ALTER TABLE "workspace_session"
            RENAME COLUMN "claudeAuthMethod" TO "authMethod"
        `)
        await queryRunner.query(`
            ALTER TABLE "workspace_session"
            RENAME COLUMN "claudeAuthTokenEncrypted" TO "credentialEncrypted"
        `)

        // Add provider column (default claude_code for existing rows)
        await queryRunner.query(`
            ALTER TABLE "workspace_session"
            ADD COLUMN "provider" VARCHAR(32) NOT NULL DEFAULT 'claude_code'
        `)

        // Create workspace_provider_config table for saved credentials
        await queryRunner.query(`
            CREATE TABLE "workspace_provider_config" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "projectId" VARCHAR(21) NOT NULL,
                "userId" VARCHAR(21) NOT NULL,
                "provider" VARCHAR(32) NOT NULL,
                "authMethod" VARCHAR(32) NOT NULL,
                "credentialEncrypted" TEXT,
                "isConfigured" BOOLEAN NOT NULL DEFAULT FALSE,
                "label" VARCHAR(256),
                CONSTRAINT "pk_workspace_provider_config" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_workspace_provider_config_user_project"
            ON "workspace_provider_config"("userId", "projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_workspace_provider_config_unique"
            ON "workspace_provider_config"("userId", "projectId", "provider")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "workspace_provider_config"`)
        await queryRunner.query(`ALTER TABLE "workspace_session" DROP COLUMN IF EXISTS "provider"`)
        await queryRunner.query(`ALTER TABLE "workspace_session" RENAME COLUMN "credentialEncrypted" TO "claudeAuthTokenEncrypted"`)
        await queryRunner.query(`ALTER TABLE "workspace_session" RENAME COLUMN "authMethod" TO "claudeAuthMethod"`)
    }
}
