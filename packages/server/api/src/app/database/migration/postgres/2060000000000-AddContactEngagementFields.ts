import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddContactEngagementFields2060000000000 implements MigrationInterface {
    name = 'AddContactEngagementFields2060000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Contact enrichment columns ---
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "externalIds" jsonb
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "tags" jsonb NOT NULL DEFAULT '[]'::jsonb
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "segment" varchar(50)
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "lifetimeValue" decimal(12,2)
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "lastInteractionAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "chatIdentityId" varchar(21)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_segment"
            ON "clawdbot_contact" ("chatbotId", "segment")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_chat_identity"
            ON "clawdbot_contact" ("chatIdentityId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_tags"
            ON "clawdbot_contact" USING GIN ("tags")
        `)

        // --- Contact events table ---
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_contact_event" (
                "id" varchar(21) PRIMARY KEY,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "contactId" varchar(21) NOT NULL REFERENCES "clawdbot_contact"("id") ON DELETE CASCADE,
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21),
                "eventType" varchar(50) NOT NULL,
                "title" varchar(500) NOT NULL,
                "description" text,
                "eventData" jsonb,
                "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "source" varchar(100),
                "engagementRuleId" varchar(21),
                "engagementExecutionId" varchar(21)
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_event_contact"
            ON "clawdbot_contact_event" ("contactId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_event_project"
            ON "clawdbot_contact_event" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_event_type"
            ON "clawdbot_contact_event" ("contactId", "eventType")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_event_occurred"
            ON "clawdbot_contact_event" ("contactId", "occurredAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_contact_event"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_tags"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_chat_identity"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_segment"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "chatIdentityId"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "lastInteractionAt"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "lifetimeValue"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "segment"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "tags"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_contact" DROP COLUMN IF EXISTS "externalIds"`)
    }
}
