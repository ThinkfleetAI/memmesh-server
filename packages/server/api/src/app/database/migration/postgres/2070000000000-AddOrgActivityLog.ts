import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgActivityLog2070000000000 implements MigrationInterface {
    name = 'AddOrgActivityLog2070000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "org_activity_log" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21),
                "goalId" varchar(21),
                "eventType" varchar(64) NOT NULL,
                "summary" text NOT NULL,
                "detail" jsonb,
                "positionTitle" varchar,
                "sessionId" varchar,
                "status" varchar(16) NOT NULL DEFAULT 'success',
                CONSTRAINT "pk_org_activity_log" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_activity_log_project" ON "org_activity_log" ("projectId", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_activity_log_position" ON "org_activity_log" ("positionId", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_activity_log_goal" ON "org_activity_log" ("goalId", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_activity_log_event_type" ON "org_activity_log" ("projectId", "eventType")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "org_activity_log"`)
    }
}
