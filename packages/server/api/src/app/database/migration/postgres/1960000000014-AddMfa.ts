import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMfa1960000000014 implements MigrationInterface {
    name = 'AddMfa1960000000014'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "user"
            ADD COLUMN IF NOT EXISTS "mfaSecret" character varying
        `)
        await queryRunner.query(`
            ALTER TABLE "user"
            ADD COLUMN IF NOT EXISTS "mfaEnabled" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN IF EXISTS "mfaEnabled"`)
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN IF EXISTS "mfaSecret"`)
    }
}
