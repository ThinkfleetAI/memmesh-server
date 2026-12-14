import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddIndustryAndPreferredPersona1792000000000 implements MigrationInterface {
    name = 'AddIndustryAndPreferredPersona1792000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "industry" character varying
        `)
        await queryRunner.query(`
            ALTER TABLE "user"
            ADD COLUMN IF NOT EXISTS "preferredPersonaId" character varying
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "user"
            DROP COLUMN IF EXISTS "preferredPersonaId"
        `)
        await queryRunner.query(`
            ALTER TABLE "platform"
            DROP COLUMN IF EXISTS "industry"
        `)
    }
}
