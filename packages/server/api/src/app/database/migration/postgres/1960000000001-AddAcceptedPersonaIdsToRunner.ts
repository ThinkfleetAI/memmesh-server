import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAcceptedPersonaIdsToRunner1960000000001 implements MigrationInterface {
    name = 'AddAcceptedPersonaIdsToRunner1960000000001'

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "agent_runner"
            ADD COLUMN IF NOT EXISTS "acceptedPersonaIds" jsonb NOT NULL DEFAULT '[]'
        `)
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "agent_runner"
            DROP COLUMN IF EXISTS "acceptedPersonaIds"
        `)
    }
}
