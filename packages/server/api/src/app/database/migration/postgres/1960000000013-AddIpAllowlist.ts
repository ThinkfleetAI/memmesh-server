import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddIpAllowlist1960000000013 implements MigrationInterface {
    name = 'AddIpAllowlist1960000000013'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "ipAllowlist" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "platform" DROP COLUMN IF EXISTS "ipAllowlist"`)
    }
}
