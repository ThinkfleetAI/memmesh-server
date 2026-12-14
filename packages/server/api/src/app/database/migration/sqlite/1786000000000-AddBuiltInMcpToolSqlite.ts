import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBuiltInMcpToolSqlite1786000000000 implements MigrationInterface {
    name = 'AddBuiltInMcpToolSqlite1786000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot_tool"
            ADD COLUMN "builtInToolName" VARCHAR NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // SQLite doesn't support DROP COLUMN easily; this is a deprecated path
    }
}
