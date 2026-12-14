import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddA2pBrandFeedbackSqlite3350000000000 implements MigrationInterface {
    name = 'AddA2pBrandFeedbackSqlite3350000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "a2p_brand_registration" ADD COLUMN "brandFeedback" TEXT DEFAULT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "a2p_brand_registration" DROP COLUMN "brandFeedback"`)
    }
}
