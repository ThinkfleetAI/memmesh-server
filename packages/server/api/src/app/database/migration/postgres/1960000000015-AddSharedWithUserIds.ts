import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSharedWithUserIds1960000000015 implements MigrationInterface {
    name = 'AddSharedWithUserIds1960000000015'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "app_connection"
            ADD COLUMN "sharedWithUserIds" text[] NOT NULL DEFAULT '{}'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "app_connection"
            DROP COLUMN IF EXISTS "sharedWithUserIds"
        `)
    }
}
