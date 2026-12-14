import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add right-rail config columns to `chatbot`:
 *   - fallbackMessage  — what the agent says when it can't help.
 *     Appended to systemPrompt as a behavioral instruction at call
 *     time when set.
 *   - webhookUrl       — operator-supplied endpoint for post-call
 *     events. Storage-only today; the firing path lands in a
 *     follow-up PR so operators can save the URL ahead of time.
 *   - webhookEvents    — array of event names this agent subscribes
 *     to (e.g. call.completed, call.transferred). Null = none.
 */
export class AddRightRailConfigToChatbot2890000000000 implements MigrationInterface {
    name = 'AddRightRailConfigToChatbot2890000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "fallbackMessage" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "webhookUrl" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "webhookEvents" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "webhookEvents"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "webhookUrl"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "fallbackMessage"`)
    }
}
