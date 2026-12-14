import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds media + RCS support to clawdbot_message_template.
 *   - mediaAssetIds: jsonb array of ClawdbotMediaAsset ids attached to body
 *   - rcsContent:    jsonb structured RCS payload (card/carousel/text)
 *
 * Both are nullable. Existing rows keep working unchanged.
 */
export class AddMessageTemplateMedia2160000000000 implements MigrationInterface {
    name = 'AddMessageTemplateMedia2160000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "mediaAssetIds" jsonb
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "rcsContent" jsonb
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            DROP COLUMN IF EXISTS "rcsContent"
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            DROP COLUMN IF EXISTS "mediaAssetIds"
        `)
    }
}
