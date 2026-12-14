import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgFeedbackLoopSqlite2120000000000 implements MigrationInterface {
    name = 'AddOrgFeedbackLoopSqlite2120000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "goal_proposal" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "proposedByPositionId" varchar(21) NOT NULL,
                "targetPositionId" varchar(21) NOT NULL,
                "reviewedByUserId" varchar(21),
                "title" varchar NOT NULL,
                "description" text,
                "justification" text NOT NULL,
                "priority" varchar(16) NOT NULL DEFAULT 'medium',
                "status" varchar(16) NOT NULL DEFAULT 'pending',
                "reviewComment" text,
                "createdGoalId" varchar(21),
                "reviewedAt" datetime,
                CONSTRAINT "fk_goal_proposal_proposer" FOREIGN KEY ("proposedByPositionId") REFERENCES "org_position"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_goal_proposal_target" FOREIGN KEY ("targetPositionId") REFERENCES "org_position"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_project" ON "goal_proposal" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_status" ON "goal_proposal" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_proposer" ON "goal_proposal" ("proposedByPositionId")`)

        await queryRunner.query(`
            CREATE TABLE "position_status_report" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21) NOT NULL,
                "period" varchar(16) NOT NULL DEFAULT 'daily',
                "periodStart" datetime NOT NULL,
                "periodEnd" datetime NOT NULL,
                "summary" text NOT NULL,
                "metrics" text NOT NULL DEFAULT '{}',
                "directReportSummaries" text,
                CONSTRAINT "fk_status_report_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_status_report_position" ON "position_status_report" ("positionId")`)

        await queryRunner.query(`
            CREATE TABLE "position_feedback" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21) NOT NULL,
                "sourceId" varchar(21) NOT NULL,
                "sourceType" varchar(16) NOT NULL,
                "category" varchar(32) NOT NULL DEFAULT 'general',
                "rating" integer NOT NULL,
                "comment" text,
                "referenceId" varchar(21),
                "referenceType" varchar(32),
                CONSTRAINT "fk_position_feedback_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_position_feedback_position" ON "position_feedback" ("positionId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "position_feedback"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "position_status_report"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "goal_proposal"`)
    }
}
