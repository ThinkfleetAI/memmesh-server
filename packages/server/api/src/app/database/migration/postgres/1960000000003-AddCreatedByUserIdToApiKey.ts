import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddCreatedByUserIdToApiKey1960000000003 implements MigrationInterface {
    name = 'AddCreatedByUserIdToApiKey1960000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN "createdByUserId" character varying(21)
        `)

        // Backfill existing keys: set createdByUserId to the platform owner
        await queryRunner.query(`
            UPDATE "flobyte_api_key" ak
            SET "createdByUserId" = p."ownerId"
            FROM "platform" p
            WHERE ak."platformId" = p."id"
              AND ak."createdByUserId" IS NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            DROP COLUMN "createdByUserId"
        `)
    }
}
