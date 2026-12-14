import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMediaAssetSqlite2150000000000 implements MigrationInterface {
    name = 'AddMediaAssetSqlite2150000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "clawdbot_media_asset" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "type" varchar(16) NOT NULL,
                "mimeType" varchar(128) NOT NULL,
                "filename" varchar(512) NOT NULL,
                "storageKey" varchar(1024) NOT NULL,
                "url" varchar(2048),
                "width" integer,
                "height" integer,
                "durationMs" integer,
                "sizeBytes" bigint NOT NULL,
                "altText" text,
                "tags" text NOT NULL DEFAULT '[]',
                "uploadedByUserId" varchar(21)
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
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_media_asset"`)
    }
}
