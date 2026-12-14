import { MigrationInterface, QueryRunner } from 'typeorm'

export class ExtendChatbotForClawdbot1775000000000 implements MigrationInterface {
    name = 'ExtendChatbotForClawdbot1775000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add agent-specific columns to chatbot table
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "temperature" float`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "maxTokens" integer`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "maxSteps" integer`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "platformId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "workerRuntime" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "reasoningMode" boolean`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "reasoningMode"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "workerRuntime"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "platformId"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "maxSteps"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "maxTokens"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "temperature"`)
    }
}
