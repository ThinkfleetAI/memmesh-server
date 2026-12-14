import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddColumnRules1781000000000 implements MigrationInterface {
    name = 'AddColumnRules1781000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_board_column" ADD COLUMN IF NOT EXISTS "rules" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_board_column" DROP COLUMN IF EXISTS "rules"`)
    }
}
