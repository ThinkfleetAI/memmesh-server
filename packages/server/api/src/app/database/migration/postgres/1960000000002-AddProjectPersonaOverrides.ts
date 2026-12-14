import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProjectPersonaOverrides1960000000002 implements MigrationInterface {
    name = 'AddProjectPersonaOverrides1960000000002'

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "agent_runner"
            ADD COLUMN IF NOT EXISTS "projectPersonaOverrides" jsonb NOT NULL DEFAULT '{}'
        `)
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "agent_runner"
            DROP COLUMN IF EXISTS "projectPersonaOverrides"
        `)
    }
}
