import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddDesktopToWorkspacePod1850000000000 implements MigrationInterface {
    name = 'AddDesktopToWorkspacePod1850000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            ADD COLUMN "desktopEnabled" BOOLEAN NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            ADD COLUMN "vncUrl" VARCHAR(1024)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            DROP COLUMN "vncUrl"
        `)
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            DROP COLUMN "desktopEnabled"
        `)
    }
}
