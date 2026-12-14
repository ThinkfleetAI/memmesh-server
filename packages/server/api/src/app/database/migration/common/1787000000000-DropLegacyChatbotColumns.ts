import { MigrationInterface, QueryRunner } from 'typeorm'

export class DropLegacyChatbotColumns1787000000000 implements MigrationInterface {
    name = 'DropLegacyChatbotColumns1787000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Drop legacy columns from original Chatbot1694902537040 migration
        // that RepairChatbotTables1772220914000 was supposed to remove
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "displayName"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "dataSources"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "prompt"`)
    }

    public async down(): Promise<void> {
        // No-op: these are legacy columns that should not be restored
    }
}
