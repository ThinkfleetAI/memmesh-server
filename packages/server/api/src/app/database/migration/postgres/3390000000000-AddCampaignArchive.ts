import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Public-archive support for campaigns.
 *
 * Adds a JSONB `archive` column carrying the archive settings blob
 * (enabled, publicSlug, title, description, allowIndexing). A partial
 * unique index on the slug (extracted via `archive->>'publicSlug'`)
 * keeps lookups fast on the public archive route and prevents slug
 * collisions within a project. Slugs are nullable; only campaigns
 * with archive enabled hold one.
 */
export class AddCampaignArchive3390000000000 implements MigrationInterface {
    name = 'AddCampaignArchive3390000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "campaign" ADD COLUMN IF NOT EXISTS "archive" jsonb
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_campaign_archive_slug"
            ON "campaign" ("projectId", ("archive"->>'publicSlug'))
            WHERE "archive" IS NOT NULL AND "archive"->>'publicSlug' IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_campaign_archive_slug"`)
        await queryRunner.query(`ALTER TABLE "campaign" DROP COLUMN IF EXISTS "archive"`)
    }
}
