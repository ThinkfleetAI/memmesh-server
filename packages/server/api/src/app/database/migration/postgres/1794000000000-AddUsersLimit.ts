import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddUsersLimit1794000000000 implements MigrationInterface {
    name = 'AddUsersLimit1794000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "usersLimit" integer DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usersLimit" integer DEFAULT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "usersLimit"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usersLimit"`)
    }
}
