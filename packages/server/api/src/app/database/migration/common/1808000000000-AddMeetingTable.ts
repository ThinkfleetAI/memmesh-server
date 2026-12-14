import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMeetingTable1808000000000 implements MigrationInterface {
    name = 'AddMeetingTable1808000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "meeting" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" VARCHAR(21) NOT NULL,
                "platformId" VARCHAR NOT NULL,
                "title" VARCHAR NOT NULL,
                "meetingUrl" VARCHAR,
                "meetingPlatform" VARCHAR,
                "scheduledStart" VARCHAR,
                "scheduledEnd" VARCHAR,
                "actualStart" VARCHAR,
                "actualEnd" VARCHAR,
                "status" VARCHAR NOT NULL DEFAULT 'SCHEDULED',
                "recallBotId" VARCHAR,
                "recallConnectionId" VARCHAR,
                "transcriptRaw" TEXT,
                "summary" TEXT,
                "actionItems" JSONB,
                "participants" JSONB,
                "knowledgeBaseDocumentId" VARCHAR,
                "calendarEventId" VARCHAR,
                "calendarPieceName" VARCHAR,
                "durationMinutes" INTEGER,
                "metadata" JSONB,
                CONSTRAINT "pk_meeting" PRIMARY KEY ("id"),
                CONSTRAINT "fk_meeting_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_meeting_project_id" ON "meeting" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_meeting_status" ON "meeting" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_meeting_recall_bot" ON "meeting" ("recallBotId")`)

        // Meeting minutes billing columns on flobyte_platform_plan
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "includedMeetingMinutes" INTEGER NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "meetingMinutesUsedThisMonth" INTEGER NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "lastMeetingResetDate" VARCHAR
        `)

        // Included meeting minutes per plan definition
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "includedMeetingMinutes" INTEGER NOT NULL DEFAULT 0
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "includedMeetingMinutes"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "lastMeetingResetDate"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "meetingMinutesUsedThisMonth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "includedMeetingMinutes"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_meeting_recall_bot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_meeting_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_meeting_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "meeting"`)
    }
}
