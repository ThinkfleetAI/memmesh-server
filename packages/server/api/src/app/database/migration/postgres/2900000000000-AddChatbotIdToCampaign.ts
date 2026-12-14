import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `chatbotId` to `campaign` for the new VOICE channel.
 *
 * VOICE campaigns dial each recipient through an Agent (Chatbot) — the
 * agent's system prompt is the "content" rather than a message
 * template. Nullable because all other channels (email/sms/rcs/etc.)
 * don't carry a chatbotId.
 */
export class AddChatbotIdToCampaign2900000000000 implements MigrationInterface {
    name = 'AddChatbotIdToCampaign2900000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "campaign" ADD COLUMN "chatbotId" character varying(21)`)
        await queryRunner.query(
            `CREATE INDEX "idx_campaign_chatbot" ON "campaign" ("chatbotId") WHERE "chatbotId" IS NOT NULL`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_campaign_chatbot"`)
        await queryRunner.query(`ALTER TABLE "campaign" DROP COLUMN "chatbotId"`)
    }
}
