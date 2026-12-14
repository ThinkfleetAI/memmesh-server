import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceCatalog2330000000000 implements MigrationInterface {
    name = 'AddVoiceCatalog2330000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "voice_catalog" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "voiceId" character varying(255) NOT NULL,
                "name" character varying(255) NOT NULL,
                "gender" character varying(32) NOT NULL,
                "language" character varying(16) NOT NULL,
                "accent" character varying(64) NOT NULL,
                "provider" character varying(32) NOT NULL,
                "isActive" boolean NOT NULL DEFAULT true,
                "isSystem" boolean NOT NULL DEFAULT false,
                "platformId" character varying(21),
                "sortOrder" integer NOT NULL DEFAULT 0,
                CONSTRAINT "PK_voice_catalog" PRIMARY KEY ("id")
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
