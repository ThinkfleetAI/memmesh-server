import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEditionSlugToPlatformSqlite2247000000000 implements MigrationInterface {
    name = 'AddEditionSlugToPlatformSqlite2247000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "platform" ADD COLUMN "editionSlug" varchar(64)`)
        await queryRunner.query(`CREATE INDEX "idx_platform_edition_slug" ON "platform" ("editionSlug")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_platform_edition_slug"`)
        // SQLite: drop column requires table rebuild. Leaving as no-op.
    }
}
