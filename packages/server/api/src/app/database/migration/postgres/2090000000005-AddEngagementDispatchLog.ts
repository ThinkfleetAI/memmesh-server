import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Append-only audit log of every engagement rule → contact dispatch.
 *
 * Two consumers:
 *   1. Admin UI — dispatch history page
 *   2. customer-engagement piece — polling trigger 'engagement-rule-dispatched'
 *      that flows subscribe to via our trigger polling endpoint
 */
export class AddEngagementDispatchLog2090000000005 implements MigrationInterface {
    name = 'AddEngagementDispatchLog2090000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_engagement_dispatch_log" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "engagementRuleId" character varying(21) NOT NULL,
                "engagementExecutionId" character varying(21),
                "contactId" character varying(21) NOT NULL,
                "chatIdentityId" character varying(21),
                "path" character varying(32) NOT NULL,
                "status" character varying(16) NOT NULL,
                "messageTemplateId" character varying(21),
                "variantId" character varying,
                "variantLabel" character varying,
                "renderedSnippet" text,
                "errorMessage" text,
                "dispatchedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "PK_clawdbot_engagement_dispatch_log" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_dispatch_log_project_dispatched"
            ON "clawdbot_engagement_dispatch_log" ("projectId", "dispatchedAt" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_dispatch_log_rule"
            ON "clawdbot_engagement_dispatch_log" ("engagementRuleId", "dispatchedAt" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_dispatch_log_contact"
            ON "clawdbot_engagement_dispatch_log" ("contactId", "dispatchedAt" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_dispatch_log_template_variant"
            ON "clawdbot_engagement_dispatch_log" ("messageTemplateId", "variantId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_dispatch_log_template_variant"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_dispatch_log_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_dispatch_log_rule"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_dispatch_log_project_dispatched"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_dispatch_log"`)
    }
}
