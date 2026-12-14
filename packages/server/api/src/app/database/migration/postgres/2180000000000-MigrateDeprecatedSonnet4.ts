import { MigrationInterface, QueryRunner } from 'typeorm'

export class MigrateDeprecatedSonnet42180000000000 implements MigrationInterface {
    name = 'MigrateDeprecatedSonnet42180000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE "persona"
            SET "defaultModelId" = 'claude-sonnet-4-5'
            WHERE "defaultModelId" = 'claude-sonnet-4-20250514'
        `)
        await queryRunner.query(`
            UPDATE "chatbot"
            SET "modelName" = 'claude-sonnet-4-5'
            WHERE "modelName" = 'claude-sonnet-4-20250514'
        `)
    }

    public async down(): Promise<void> {
        // No-op — downgrading to a deprecated model is intentionally not supported.
    }
}
