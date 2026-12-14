import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkspacePod1777000000002 implements MigrationInterface {
    name = 'AddWorkspacePod1777000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "workspace_pod" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" VARCHAR(21) NOT NULL,
                "chatbotId" VARCHAR(21) NOT NULL,
                "runtimeType" VARCHAR(32) NOT NULL,
                "containerId" VARCHAR(255),
                "gatewayUrl" VARCHAR(255),
                "status" VARCHAR(32) NOT NULL DEFAULT 'provisioning',
                "cpu" VARCHAR(16) NOT NULL DEFAULT '1',
                "memory" VARCHAR(16) NOT NULL DEFAULT '2Gi',
                "storageSizeGb" INTEGER NOT NULL DEFAULT 2,
                "errorMessage" TEXT,
                CONSTRAINT "pk_workspace_pod" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_workspace_pod_project_id" ON "workspace_pod" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_workspace_pod_chatbot_id" ON "workspace_pod" ("chatbotId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_workspace_pod_status" ON "workspace_pod" ("status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_pod_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_pod_chatbot_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_pod_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "workspace_pod"`)
    }
}
