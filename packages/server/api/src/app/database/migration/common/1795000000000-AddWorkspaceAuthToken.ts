import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkspaceAuthToken1795000000000 implements MigrationInterface {
    name = 'AddWorkspaceAuthToken1795000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "workspace_pod" ADD COLUMN IF NOT EXISTS "authToken" VARCHAR(255)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "workspace_pod" DROP COLUMN IF EXISTS "authToken"
        `)
    }
}
