import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M5.1 — adds the per-chatbot embed-origin allowlist. The public chat
 * endpoints check the request Origin against this list (when set);
 * NULL means "no allowlist enforced", preserving existing behavior for
 * already-deployed chatbots.
 */
export class AddChatbotAllowedEmbedOrigins2540000000000 implements MigrationInterface {
    name = 'AddChatbotAllowedEmbedOrigins2540000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "allowedEmbedOrigins" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "allowedEmbedOrigins"`)
    }
}
