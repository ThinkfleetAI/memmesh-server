import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add optional `locationId` to `landing_page` so multi-location operators
 * can pin a page to a specific store / branch / region (matching the
 * pattern Customer + Interaction already use). Backwards-compatible:
 * existing rows get NULL and continue to behave as project-wide pages.
 */
export class AddLandingPageLocationId2700000000000 implements MigrationInterface {
    name = 'AddLandingPageLocationId2700000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "landing_page" ADD COLUMN IF NOT EXISTS "locationId" varchar(21)`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_landing_page_project_location" ON "landing_page" ("projectId", "locationId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_landing_page_project_location"`)
        await queryRunner.query(`ALTER TABLE "landing_page" DROP COLUMN IF EXISTS "locationId"`)
    }
}
