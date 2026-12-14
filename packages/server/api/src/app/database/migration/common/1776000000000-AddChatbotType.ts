import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddChatbotType1776000000000 implements MigrationInterface {
    name = 'AddChatbotType1776000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot"
            ADD COLUMN IF NOT EXISTS "type" VARCHAR(20) NOT NULL DEFAULT 'CHATBOT'
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_chatbot_project_type"
            ON "chatbot" ("projectId", "type")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_chatbot_project_type"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "type"`)
    }
}
