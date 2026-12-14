import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Branded AI message templates. Adds:
 *   - isSystem (boolean) — locks template against deletion when true
 *   - systemKey (string, nullable, unique per project) — stable identifier
 *     the seeder uses to upsert + upgrade seeded templates across runs
 *   - category (string, nullable) — operator-facing grouping in the rule
 *     editor (winback, welcome, birthday, receipt, promotional, plain)
 *
 * Seeded rows are created lazily at first use by the
 * messageTemplateSeederService, not via this migration, so newly-created
 * projects + projects that existed before the seeder get the same treatment.
 */
export class AddSystemMessageTemplates3240000000000 implements MigrationInterface {
    name = 'AddSystemMessageTemplates3240000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "isSystem" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "systemKey" character varying(64)
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_message_template"
            ADD COLUMN IF NOT EXISTS "category" character varying(32)
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_message_template_project_system_key"
            ON "clawdbot_message_template" ("projectId", "systemKey")
            WHERE "systemKey" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_message_template_project_system_key"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_message_template" DROP COLUMN IF EXISTS "category"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_message_template" DROP COLUMN IF EXISTS "systemKey"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_message_template" DROP COLUMN IF EXISTS "isSystem"`)
    }
}
