import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddGptBuilderConnectedFields1860000000001 implements MigrationInterface {
    name = 'AddGptBuilderConnectedFields1860000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Check which columns already exist
        const isSqlite = queryRunner.connection.options.type === 'sqlite'
        let existingColumns: Set<string>

        if (isSqlite) {
            const cols = await queryRunner.query(`PRAGMA table_info('gpt_template')`)
            existingColumns = new Set(cols.map((c: any) => c.name))
        } else {
            const cols = await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'gpt_template'`)
            existingColumns = new Set(cols.map((c: any) => c.column_name))
        }

        if (!existingColumns.has('gptType')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "gptType" varchar(16) NOT NULL DEFAULT 'built_in'`)
        }
        if (!existingColumns.has('connectedProvider')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedProvider" varchar(32)`)
        }
        if (!existingColumns.has('connectedEndpoint')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedEndpoint" text`)
        }
        if (!existingColumns.has('connectedModelId')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedModelId" varchar`)
        }
        if (!existingColumns.has('connectedApiKeyEncrypted')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedApiKeyEncrypted" text`)
        }
        if (!existingColumns.has('connectedApiKeyHint')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedApiKeyHint" varchar`)
        }
        if (!existingColumns.has('connectedConfig')) {
            await queryRunner.query(`ALTER TABLE "gpt_template" ADD "connectedConfig" text`)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedConfig"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedApiKeyHint"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedApiKeyEncrypted"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedModelId"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedEndpoint"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "connectedProvider"`)
        await queryRunner.query(`ALTER TABLE "gpt_template" DROP COLUMN IF EXISTS "gptType"`)
    }
}
