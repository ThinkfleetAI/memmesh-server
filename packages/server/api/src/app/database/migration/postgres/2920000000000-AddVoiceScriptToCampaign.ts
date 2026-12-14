import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `voiceScript` JSONB column to `campaign`.
 *
 * Backs the new outbound voice script builder — operators authoring
 * a per-campaign greeting + system-prompt addendum that the
 * voice-stream-handler applies on top of the agent's defaults at
 * call time. Nullable; non-voice campaigns + voice campaigns that
 * don't customize the script leave it null.
 */
export class AddVoiceScriptToCampaign2920000000000 implements MigrationInterface {
    name = 'AddVoiceScriptToCampaign2920000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "campaign" ADD COLUMN "voiceScript" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "campaign" DROP COLUMN "voiceScript"`)
    }
}
