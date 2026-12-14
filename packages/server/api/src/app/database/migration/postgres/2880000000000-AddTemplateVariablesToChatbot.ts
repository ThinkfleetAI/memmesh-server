import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `templateVariables` JSONB column to `chatbot`.
 *
 * Backs the new Variables panel UX (Retell parity) — operator-defined
 * `{{var}}` substitutions applied to the system prompt at call time.
 * Nullable so existing rows continue to validate; the prompt
 * interpolator treats null as an empty array.
 */
export class AddTemplateVariablesToChatbot2880000000000 implements MigrationInterface {
    name = 'AddTemplateVariablesToChatbot2880000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN "templateVariables" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN "templateVariables"`)
    }
}
