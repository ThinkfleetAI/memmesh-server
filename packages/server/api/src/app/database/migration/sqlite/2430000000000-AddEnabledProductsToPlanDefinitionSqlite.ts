import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEnabledProductsToPlanDefinitionSqlite2430000000000 implements MigrationInterface {
    name = 'AddEnabledProductsToPlanDefinitionSqlite2430000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN "enabledProducts" text NOT NULL DEFAULT '[]'`)
        await queryRunner.query(`
            UPDATE "flobyte_plan_definition"
            SET "enabledProducts" = CASE
                WHEN LOWER(name) LIKE '%enterprise%' THEN '["platform","growth","shield"]'
                WHEN LOWER(name) LIKE '%growth%' THEN '["growth"]'
                WHEN LOWER(name) LIKE '%shield%' THEN '["shield"]'
                ELSE '["platform"]'
            END
            WHERE "enabledProducts" = '[]'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN "enabledProducts"`)
    }
}
