import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Thumbnail Studio v1. Adds `social_thumbnail` — one row per operator-
 * requested image generation. Generation runs through LiteLLM (Flux
 * Schnell by default) and the resulting bytes are rehosted via the
 * file service; the row stores the prompt, model + size for audit, and
 * a fileId + imageUrl pointer to the rehosted output.
 *
 * Status lifecycle: PENDING → GENERATING → READY | FAILED.
 *
 * Indices:
 *   - (projectId, status) — list pending/failed for an admin view.
 *   - (projectId, created) — gallery list ordered newest-first.
 */
export class AddSocialThumbnail3250000000000 implements MigrationInterface {
    name = 'AddSocialThumbnail3250000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_thumbnail" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "prompt" text NOT NULL,
                "model" character varying(120) NOT NULL,
                "size" character varying(32) NOT NULL,
                "status" character varying(32) NOT NULL,
                "fileId" character varying(21),
                "imageUrl" character varying(2048),
                "error" character varying(2000),
                "generationTimeMs" integer,
                "createdByUserId" character varying(21),
                CONSTRAINT "PK_social_thumbnail" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_social_thumbnail_project_status"
            ON "social_thumbnail" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_social_thumbnail_project_created"
            ON "social_thumbnail" ("projectId", "created")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_social_thumbnail_project_created"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_social_thumbnail_project_status"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "social_thumbnail"`)
    }
}
