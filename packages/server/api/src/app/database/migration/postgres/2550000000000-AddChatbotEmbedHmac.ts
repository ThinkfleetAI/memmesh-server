import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M5.2 — adds the per-chatbot HMAC secret + opt-in flag for the
 * public message endpoint. embedSecret stays NULL until the operator
 * generates one; embedHmacRequired defaults to false so existing
 * chatbots keep accepting unsigned requests.
 */
export class AddChatbotEmbedHmac2550000000000 implements MigrationInterface {
    name = 'AddChatbotEmbedHmac2550000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "embedSecret" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "embedHmacRequired" boolean NOT NULL DEFAULT false`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "embedHmacRequired"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "embedSecret"`)
    }
}
