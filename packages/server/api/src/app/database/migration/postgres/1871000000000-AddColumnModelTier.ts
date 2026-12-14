import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddColumnModelTier1871000000000 implements MigrationInterface {
    name = 'AddColumnModelTier1871000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project_board_column"
            ADD COLUMN "modelTier" varchar(20) NOT NULL DEFAULT 'auto'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project_board_column"
            DROP COLUMN "modelTier"
        `)
    }
}
