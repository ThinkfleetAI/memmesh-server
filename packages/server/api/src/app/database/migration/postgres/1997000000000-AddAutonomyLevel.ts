import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAutonomyLevel1997000000000 implements MigrationInterface {
    name = 'AddAutonomyLevel1997000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_position"
            ADD COLUMN IF NOT EXISTS "autonomyLevel" varchar(32)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_position"
            DROP COLUMN IF EXISTS "autonomyLevel"
        `)
    }
}
