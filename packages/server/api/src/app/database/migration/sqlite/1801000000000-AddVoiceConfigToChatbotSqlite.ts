import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceConfigToChatbotSqlite1801000000000 implements MigrationInterface {
    name = 'AddVoiceConfigToChatbotSqlite1801000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "voiceEnabled" boolean DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "voiceConfig" text DEFAULT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // SQLite doesn't support DROP COLUMN easily; these are no-ops on rollback
        await queryRunner.query(`SELECT 1`)
    }
}
