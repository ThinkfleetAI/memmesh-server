import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `agentHandbook` JSONB column to `chatbot`.
 *
 * Backs the new Agent Handbook UX (Retell-parity toggles for prompt
 * augmentations: Personality & Tone, Accuracy & Format, Trust &
 * Safety). Nullable so existing rows continue to validate; the agent
 * execution engine falls back to AGENT_HANDBOOK_DEFAULTS when the
 * column is null.
 */
export class AddAgentHandbookToChatbot2870000000000 implements MigrationInterface {
    name = 'AddAgentHandbookToChatbot2870000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "agentHandbook" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "agentHandbook"`)
    }
}
