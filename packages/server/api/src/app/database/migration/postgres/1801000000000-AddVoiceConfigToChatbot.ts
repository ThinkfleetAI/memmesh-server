import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceConfigToChatbot1801000000000 implements MigrationInterface {
    name = 'AddVoiceConfigToChatbot1801000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "voiceEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "voiceConfig" jsonb DEFAULT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "voiceConfig"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "voiceEnabled"`)
    }
}
