import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMediaAsset2150000000000 implements MigrationInterface {
    name = 'AddMediaAsset2150000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "clawdbot_media_asset" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "type" character varying(16) NOT NULL,
                "mimeType" character varying(128) NOT NULL,
                "filename" character varying(512) NOT NULL,
                "storageKey" character varying(1024) NOT NULL,
                "url" character varying(2048),
                "width" integer,
                "height" integer,
                "durationMs" integer,
                "sizeBytes" bigint NOT NULL,
                "altText" text,
                "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "uploadedByUserId" character varying(21),
                CONSTRAINT "PK_clawdbot_media_asset" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_media_asset_project_type"
            ON "clawdbot_media_asset" ("projectId", "type")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_media_asset_project_created"
            ON "clawdbot_media_asset" ("projectId", "created")
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_media_asset"
            ADD CONSTRAINT "fk_media_asset_project"
            FOREIGN KEY ("projectId") REFERENCES "project"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "clawdbot_media_asset"`)
    }
}
