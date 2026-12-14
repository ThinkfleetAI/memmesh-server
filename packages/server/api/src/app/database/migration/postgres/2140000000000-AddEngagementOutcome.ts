import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngagementOutcome2140000000000 implements MigrationInterface {
    name = 'AddEngagementOutcome2140000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "clawdbot_engagement_outcome" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "ruleId" character varying(21) NOT NULL,
                "executionId" character varying(21),
                "contactId" character varying,
                "outcome" character varying(16) NOT NULL,
                "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "metadata" jsonb,
                CONSTRAINT "PK_clawdbot_engagement_outcome" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_engagement_outcome_rule_occurred"
            ON "clawdbot_engagement_outcome" ("projectId", "ruleId", "occurredAt")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_engagement_outcome_project_occurred"
            ON "clawdbot_engagement_outcome" ("projectId", "occurredAt")
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_outcome"
            ADD CONSTRAINT "fk_engagement_outcome_rule"
            FOREIGN KEY ("ruleId") REFERENCES "clawdbot_engagement_rule"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_outcome"
            ADD CONSTRAINT "fk_engagement_outcome_execution"
            FOREIGN KEY ("executionId") REFERENCES "clawdbot_engagement_execution"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "clawdbot_engagement_outcome"`)
    }
}
