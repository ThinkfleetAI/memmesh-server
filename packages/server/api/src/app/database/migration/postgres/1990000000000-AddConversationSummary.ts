import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddConversationSummary1990000000000 implements MigrationInterface {
    name = 'AddConversationSummary1990000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "summary" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "summary"`)
    }
}
