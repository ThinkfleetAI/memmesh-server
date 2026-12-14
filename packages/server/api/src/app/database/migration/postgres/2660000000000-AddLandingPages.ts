import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Landing page builder — drag-drop block-based pages a business owner
 * can publish at /p/:slug. Each page is a list of typed blocks
 * (hero/text/image/button/form/divider/video/spacer). Form submits
 * become Customer rows the same way QR captures do.
 */
export class AddLandingPages2660000000000 implements MigrationInterface {
    name = 'AddLandingPages2660000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "landing_page" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "slug" varchar(64) NOT NULL,
                "name" varchar(255) NOT NULL,
                "title" varchar(255) NOT NULL,
                "description" text,
                "blocks" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "theme" jsonb,
                "published" boolean NOT NULL DEFAULT false,
                "publishedAt" TIMESTAMP WITH TIME ZONE,
                "viewCount" integer NOT NULL DEFAULT 0,
                "submitCount" integer NOT NULL DEFAULT 0,
                "metadata" jsonb,
                CONSTRAINT "pk_landing_page" PRIMARY KEY ("id"),
                CONSTRAINT "uq_landing_page_slug" UNIQUE ("slug")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_landing_page_project" ON "landing_page" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_landing_page_slug" ON "landing_page" ("slug")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "landing_page"`)
    }
}
