import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSyncMapping1904000000000 implements MigrationInterface {
    name = 'AddSyncMapping1904000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add webhook fields to crew_project_integration
        await queryRunner.query(`ALTER TABLE "crew_project_integration" ADD COLUMN IF NOT EXISTS "webhookSecret" varchar`)
        await queryRunner.query(`ALTER TABLE "crew_project_integration" ADD COLUMN IF NOT EXISTS "webhookId" varchar`)

        // Create sync_mapping table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "sync_mapping" (
                "id" varchar(21) NOT NULL,
                "created" timestamptz NOT NULL DEFAULT now(),
                "updated" timestamptz NOT NULL DEFAULT now(),
                "integrationId" varchar(21) NOT NULL,
                "crewProjectId" varchar(21) NOT NULL,
                "taskId" varchar(21) NOT NULL,
                "externalId" varchar NOT NULL,
                "externalSource" varchar NOT NULL,
                "status" varchar NOT NULL DEFAULT 'synced',
                "lastSyncedAt" timestamptz,
                "lastExternalUpdate" timestamptz,
                "lastInternalUpdate" timestamptz,
                "syncError" text,
                "metadata" jsonb,
                CONSTRAINT "pk_sync_mapping" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_sync_mapping_integration" ON "sync_mapping" ("integrationId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_sync_mapping_task" ON "sync_mapping" ("taskId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_sync_mapping_external" ON "sync_mapping" ("integrationId", "externalId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "sync_mapping"`)
        await queryRunner.query(`ALTER TABLE "crew_project_integration" DROP COLUMN IF EXISTS "webhookId"`)
        await queryRunner.query(`ALTER TABLE "crew_project_integration" DROP COLUMN IF EXISTS "webhookSecret"`)
    }
}
