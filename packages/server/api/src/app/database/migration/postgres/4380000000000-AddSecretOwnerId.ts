import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSecretOwnerId4380000000000 implements MigrationInterface {
    name = 'AddSecretOwnerId4380000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_secret" ADD COLUMN "ownerId" character varying(21)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_secret" DROP COLUMN "ownerId"
        `)
    }
}
