import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceCatalogSqlite2330000000000 implements MigrationInterface {
    name = 'AddVoiceCatalogSqlite2330000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "voice_catalog" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "voiceId" varchar(255) NOT NULL,
                "name" varchar(255) NOT NULL,
                "gender" varchar(32) NOT NULL,
                "language" varchar(16) NOT NULL,
                "accent" varchar(64) NOT NULL,
                "provider" varchar(32) NOT NULL,
                "isActive" boolean NOT NULL DEFAULT 1,
                "isSystem" boolean NOT NULL DEFAULT 0,
                "platformId" varchar(21),
                "sortOrder" integer NOT NULL DEFAULT 0,
                PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_voice_catalog_provider_voice_id" ON "voice_catalog" ("provider", "voiceId", "platformId")`)
        await queryRunner.query(`CREATE INDEX "idx_voice_catalog_platform" ON "voice_catalog" ("platformId")`)
        await queryRunner.query(`CREATE INDEX "idx_voice_catalog_provider_active" ON "voice_catalog" ("provider", "isActive")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_voice_catalog_provider_active"`)
        await queryRunner.query(`DROP INDEX "idx_voice_catalog_platform"`)
        await queryRunner.query(`DROP INDEX "idx_voice_catalog_provider_voice_id"`)
        await queryRunner.query(`DROP TABLE "voice_catalog"`)
    }
}
