import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds end-of-call summary fields to `voice_call`. Pattern lifted from
 * Intervo's lib/callStopHandler.js which writes the same shape onto its
 * Activity model: a structured JSON pair of "what happened" + "what's
 * next" so operators can scan a call without listening to the recording.
 */
export class AddVoiceCallSummaryColumns2510000000000 implements MigrationInterface {
    name = 'AddVoiceCallSummaryColumns2510000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "voice_call" ADD COLUMN IF NOT EXISTS "summaryConversationPoints" jsonb NULL`)
        await queryRunner.query(`ALTER TABLE "voice_call" ADD COLUMN IF NOT EXISTS "summaryNextSteps" jsonb NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "voice_call" DROP COLUMN IF EXISTS "summaryNextSteps"`)
        await queryRunner.query(`ALTER TABLE "voice_call" DROP COLUMN IF EXISTS "summaryConversationPoints"`)
    }
}
