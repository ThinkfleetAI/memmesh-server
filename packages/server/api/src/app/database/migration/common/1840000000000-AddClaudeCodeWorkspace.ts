import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClaudeCodeWorkspace1840000000000 implements MigrationInterface {
    name = 'AddClaudeCodeWorkspace1840000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "workspace_session" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "projectId" VARCHAR(21) NOT NULL,
                "userId" VARCHAR(21) NOT NULL,
                "workspacePodId" VARCHAR(21),
                "status" VARCHAR(32) NOT NULL DEFAULT 'active',
                "claudeAuthMethod" VARCHAR(32) NOT NULL DEFAULT 'subscription',
                "claudeAuthTokenEncrypted" TEXT,
                "mcpToolsEnabled" JSONB NOT NULL DEFAULT '[]',
                "lastActivityAt" TIMESTAMP WITH TIME ZONE,
                "billedMinutes" INTEGER NOT NULL DEFAULT 0,
                "hibernateAfterIdleMinutes" INTEGER NOT NULL DEFAULT 30,
                "maxDailyMinutes" INTEGER,
                CONSTRAINT "pk_workspace_session" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_workspace_session_project" ON "workspace_session"("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_workspace_session_user" ON "workspace_session"("userId")`)
        await queryRunner.query(`CREATE INDEX "idx_workspace_session_status" ON "workspace_session"("status")`)

        await queryRunner.query(`
            CREATE TABLE "publish_request" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                "workspaceSessionId" VARCHAR(21) NOT NULL,
                "projectId" VARCHAR(21) NOT NULL,
                "prUrl" TEXT NOT NULL,
                "prBranch" VARCHAR(256),
                "title" VARCHAR(512) NOT NULL,
                "description" TEXT,
                "status" VARCHAR(32) NOT NULL DEFAULT 'pending_review',
                "securityScanPassed" BOOLEAN,
                "securityScanResults" JSONB,
                "reviewedBy" VARCHAR(21),
                "reviewedAt" TIMESTAMP WITH TIME ZONE,
                "deployedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_publish_request" PRIMARY KEY ("id"),
                CONSTRAINT "fk_publish_request_session" FOREIGN KEY ("workspaceSessionId") REFERENCES "workspace_session"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_publish_request_project" ON "publish_request"("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_publish_request_session" ON "publish_request"("workspaceSessionId")`)
        await queryRunner.query(`CREATE INDEX "idx_publish_request_status" ON "publish_request"("status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "publish_request"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "workspace_session"`)
    }
}
