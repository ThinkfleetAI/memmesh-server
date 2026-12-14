import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddChatbotSkillSqlite1815000000000 implements MigrationInterface {
    name = 'AddChatbotSkillSqlite1815000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "chatbot_skill" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text,
                "content" text NOT NULL DEFAULT '',
                "enabled" boolean NOT NULL DEFAULT 1,
                "priority" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_chatbot_skill" PRIMARY KEY ("id"),
                CONSTRAINT "fk_chatbot_skill_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_skill_chatbot_id" ON "chatbot_skill" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_skill_project_id" ON "chatbot_skill" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_skill"`)
    }
}
