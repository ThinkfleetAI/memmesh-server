import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Reusable message templates with placeholder syntax. Templates are
 * scoped to a project and can be referenced by engagement rules' actionConfig
 * (messageTemplateId field) and rendered against any contact's profile.
 */
export class AddMessageTemplate2090000000002 implements MigrationInterface {
    name = 'AddMessageTemplate2090000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_message_template" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "description" text,
                "channel" character varying(50) NOT NULL,
                "subject" text,
                "body" text NOT NULL,
                "placeholders" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "sampleContext" jsonb,
                "createdById" character varying(21),
                CONSTRAINT "PK_clawdbot_message_template" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_message_template_project"
            ON "clawdbot_message_template" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_message_template_project_channel"
            ON "clawdbot_message_template" ("projectId", "channel")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_message_template_project_channel"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_message_template_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_message_template"`)
    }
}
