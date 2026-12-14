import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngagementOutcomeSqlite2140000000000 implements MigrationInterface {
    name = 'AddEngagementOutcomeSqlite2140000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // The engagement-rule table may not exist in dev SQLite environments
        // (no prior sqlite migration created it). Skip outcome table entirely
        // when its parent isn't around — the heartbeat aggregation surface is
        // a no-op in that case anyway.
        const ruleTableExists = await queryRunner.hasTable('clawdbot_engagement_rule')
        if (!ruleTableExists) {
            return
        }
        await queryRunner.query(`
            CREATE TABLE "clawdbot_engagement_outcome" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "ruleId" varchar(21) NOT NULL,
                "executionId" varchar(21),
                "contactId" varchar,
                "outcome" varchar(16) NOT NULL,
                "occurredAt" datetime NOT NULL DEFAULT (datetime('now')),
                "metadata" text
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
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_outcome"`)
    }
}
