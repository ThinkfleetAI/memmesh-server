import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentToolRestrictions1982000000000 implements MigrationInterface {
    name = 'AddAgentToolRestrictions1982000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isSqlite = queryRunner.connection.options.type === 'sqlite'
        const jsonType = isSqlite ? 'text' : 'jsonb'

        // Per-agent tool restrictions (Shield governance)
        await queryRunner.query(`
            ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "allowedToolNames" ${jsonType}
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "blockedToolNames" ${jsonType}
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "allowedToolNames"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "blockedToolNames"`)
    }
}
