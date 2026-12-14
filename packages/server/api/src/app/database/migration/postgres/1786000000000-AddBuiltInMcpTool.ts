import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBuiltInMcpTool1786000000000 implements MigrationInterface {
    name = 'AddBuiltInMcpTool1786000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot_tool"
            ADD COLUMN IF NOT EXISTS "builtInToolName" VARCHAR NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot_tool"
            DROP COLUMN IF EXISTS "builtInToolName"
        `)
    }
}
