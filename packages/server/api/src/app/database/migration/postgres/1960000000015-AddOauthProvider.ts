import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOauthProvider1960000000015 implements MigrationInterface {
    name = 'AddOauthProvider1960000000015'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "oauthProvider" character varying DEFAULT 'composio'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "platform" DROP COLUMN IF EXISTS "oauthProvider"`)
    }
}
