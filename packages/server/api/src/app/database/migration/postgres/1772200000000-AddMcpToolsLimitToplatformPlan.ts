import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpToolsLimitToplatformPlan1772200000000 implements MigrationInterface {
    name = 'AddMcpToolsLimitToplatformPlan1772200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            ADD "mcpToolsLimit" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_plan" DROP COLUMN "mcpToolsLimit"
        `)
    }

}
