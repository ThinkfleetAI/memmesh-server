import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Org feedback loop — three tables for bidirectional communication.
 *
 * goal_proposal: bottom-up goal suggestions from agents requiring human
 * approval before becoming active goals.
 *
 * position_status_report: periodic LLM-generated reports per position
 * summarizing work done, blockers, and goal progress.
 *
 * position_feedback: weighted feedback from humans (3x), peers (2x),
 * and self-assessments (1x). Feeds performance scores that inform
 * persona tuning and budget allocation.
 */
export class AddOrgFeedbackLoop2120000000000 implements MigrationInterface {
    name = 'AddOrgFeedbackLoop2120000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "goal_proposal" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "proposedByPositionId" character varying(21) NOT NULL,
                "targetPositionId" character varying(21) NOT NULL,
                "reviewedByUserId" character varying(21),
                "title" character varying NOT NULL,
                "description" text,
                "justification" text NOT NULL,
                "priority" character varying(16) NOT NULL DEFAULT 'medium',
                "status" character varying(16) NOT NULL DEFAULT 'pending',
                "reviewComment" text,
                "createdGoalId" character varying(21),
                "reviewedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_goal_proposal" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_project" ON "goal_proposal" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_status" ON "goal_proposal" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX "idx_goal_proposal_proposer" ON "goal_proposal" ("proposedByPositionId")`)
        await queryRunner.query(`ALTER TABLE "goal_proposal" ADD CONSTRAINT "fk_goal_proposal_proposer" FOREIGN KEY ("proposedByPositionId") REFERENCES "org_position"("id") ON DELETE CASCADE`)
        await queryRunner.query(`ALTER TABLE "goal_proposal" ADD CONSTRAINT "fk_goal_proposal_target" FOREIGN KEY ("targetPositionId") REFERENCES "org_position"("id") ON DELETE CASCADE`)

        await queryRunner.query(`
            CREATE TABLE "position_status_report" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "positionId" character varying(21) NOT NULL,
                "period" character varying(16) NOT NULL DEFAULT 'daily',
                "periodStart" TIMESTAMP WITH TIME ZONE NOT NULL,
                "periodEnd" TIMESTAMP WITH TIME ZONE NOT NULL,
                "summary" text NOT NULL,
                "metrics" jsonb NOT NULL DEFAULT '{}',
                "directReportSummaries" jsonb,
                CONSTRAINT "PK_position_status_report" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_status_report_position" ON "position_status_report" ("positionId")`)
        await queryRunner.query(`CREATE INDEX "idx_status_report_period" ON "position_status_report" ("positionId", "period", "periodEnd" DESC)`)
        await queryRunner.query(`ALTER TABLE "position_status_report" ADD CONSTRAINT "fk_status_report_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE`)

        await queryRunner.query(`
            CREATE TABLE "position_feedback" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "positionId" character varying(21) NOT NULL,
                "sourceId" character varying(21) NOT NULL,
                "sourceType" character varying(16) NOT NULL,
                "category" character varying(32) NOT NULL DEFAULT 'general',
                "rating" integer NOT NULL,
                "comment" text,
                "referenceId" character varying(21),
                "referenceType" character varying(32),
                CONSTRAINT "PK_position_feedback" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_position_feedback_position" ON "position_feedback" ("positionId")`)
        await queryRunner.query(`CREATE INDEX "idx_position_feedback_source" ON "position_feedback" ("sourceType", "positionId")`)
        await queryRunner.query(`ALTER TABLE "position_feedback" ADD CONSTRAINT "fk_position_feedback_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "position_feedback" DROP CONSTRAINT IF EXISTS "fk_position_feedback_position"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_position_feedback_source"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_position_feedback_position"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "position_feedback"`)

        await queryRunner.query(`ALTER TABLE "position_status_report" DROP CONSTRAINT IF EXISTS "fk_status_report_position"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_status_report_period"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_status_report_position"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "position_status_report"`)

        await queryRunner.query(`ALTER TABLE "goal_proposal" DROP CONSTRAINT IF EXISTS "fk_goal_proposal_target"`)
        await queryRunner.query(`ALTER TABLE "goal_proposal" DROP CONSTRAINT IF EXISTS "fk_goal_proposal_proposer"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_goal_proposal_proposer"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_goal_proposal_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_goal_proposal_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "goal_proposal"`)
    }
}
