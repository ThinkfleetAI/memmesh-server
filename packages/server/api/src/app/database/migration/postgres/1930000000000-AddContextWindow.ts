import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddContextWindow1930000000000 implements MigrationInterface {
    name = 'AddContextWindow1930000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot"
            ADD COLUMN IF NOT EXISTS "contextWindow" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot"
            DROP COLUMN IF EXISTS "contextWindow"
        `)
    }
}
