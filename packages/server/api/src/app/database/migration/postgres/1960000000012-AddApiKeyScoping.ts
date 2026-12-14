import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddApiKeyScoping1960000000012 implements MigrationInterface {
    name = 'AddApiKeyScoping1960000000012'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN IF NOT EXISTS "permissions" text
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN IF NOT EXISTS "projectIds" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_api_key" DROP COLUMN IF EXISTS "projectIds"`)
        await queryRunner.query(`ALTER TABLE "flobyte_api_key" DROP COLUMN IF EXISTS "permissions"`)
    }
}
