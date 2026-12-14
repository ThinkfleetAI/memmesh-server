import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMonthlyAiBudgetToProjectRoleSqlite2230000000000 implements MigrationInterface {
    name = 'AddMonthlyAiBudgetToProjectRoleSqlite2230000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project_role"
            ADD COLUMN "monthlyAiBudgetCents" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project_role"
            DROP COLUMN "monthlyAiBudgetCents"
        `)
    }
}
