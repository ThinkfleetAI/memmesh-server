import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotContact1775000000007 implements MigrationInterface {
    name = 'AddClawdbotContact1775000000007'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_contact" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "phone" varchar,
                "email" varchar,
                "relationship" varchar,
                "isEmergency" boolean NOT NULL DEFAULT false,
                "priority" integer NOT NULL DEFAULT 0,
                "notes" text,
                "metadata" jsonb,
                CONSTRAINT "fk_contact_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_contact_chatbot_id" ON "clawdbot_contact" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_contact_project_id" ON "clawdbot_contact" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_chatbot_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_contact"`)
    }
}
