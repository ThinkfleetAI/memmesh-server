import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEditionSlugToPlatform2247000000000 implements MigrationInterface {
    name = 'AddEditionSlugToPlatform2247000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD COLUMN IF NOT EXISTS "editionSlug" character varying(64)
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_platform_edition_slug" ON "platform" ("editionSlug")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_platform_edition_slug"`)
        await queryRunner.query(`ALTER TABLE "platform" DROP COLUMN IF EXISTS "editionSlug"`)
    }
}
