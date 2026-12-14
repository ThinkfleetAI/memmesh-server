import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds the `variants` jsonb column to clawdbot_message_template for
 * A/B testing. Existing templates get an empty array (no variants,
 * primary subject/body act as the only path).
 */
export class AddMessageTemplateVariants2090000000004 implements MigrationInterface {
    name = 'AddMessageTemplateVariants2090000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "variants" jsonb NOT NULL DEFAULT '[]'::jsonb
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            DROP COLUMN IF EXISTS "variants"
        `)
    }
}
