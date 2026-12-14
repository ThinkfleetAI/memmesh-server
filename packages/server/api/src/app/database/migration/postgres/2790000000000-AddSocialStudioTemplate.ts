import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Social Studio template catalog. Platform-curated rows (projectId=null)
 * shipped via a seeder; future operator-uploaded templates would land
 * with a real projectId. Render jobs reference templates by id.
 */
export class AddSocialStudioTemplate2790000000000 implements MigrationInterface {
    name = 'AddSocialStudioTemplate2790000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_studio_template" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "slug" varchar(64) NOT NULL,
                "name" varchar(120) NOT NULL,
                "summary" varchar(255) NOT NULL,
                "description" text NOT NULL,
                "category" varchar(40) NOT NULL,
                "aspectRatio" varchar(8) NOT NULL,
                "tier" varchar(16) NOT NULL DEFAULT 'starter',
                "status" varchar(16) NOT NULL DEFAULT 'draft',
                "durationSec" integer NOT NULL DEFAULT 30,
                "thumbnailUrl" varchar(500),
                "previewVideoUrl" varchar(500),
                "remotionCompositionId" varchar(64),
                "props" jsonb NOT NULL DEFAULT '[]',
                "renderCostCredits" integer NOT NULL DEFAULT 5,
                "projectId" varchar(21),
                "tags" jsonb NOT NULL DEFAULT '[]',
                "sourceAttribution" varchar(500),
                CONSTRAINT "pk_social_studio_template" PRIMARY KEY ("id")
            )
        `)
        // slug + projectId is the dedup key — same slug can exist across
        // projects (platform default vs operator-overridden) but never
        // twice within the same scope.
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_social_studio_template_slug" ON "social_studio_template" ("slug", COALESCE("projectId", ''))`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_studio_template_category" ON "social_studio_template" ("category", "status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_studio_template_project" ON "social_studio_template" ("projectId", "status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "social_studio_template"`)
    }
}
