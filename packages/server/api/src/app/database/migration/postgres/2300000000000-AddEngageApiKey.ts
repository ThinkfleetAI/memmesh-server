import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngageApiKey2300000000000 implements MigrationInterface {
    name = 'AddEngageApiKey2300000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "engage_api_key" (
                "id" character varying(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21),
                "displayName" character varying(128) NOT NULL,
                "hashedValue" character varying(128) NOT NULL,
                "truncatedValue" character varying(16) NOT NULL,
                "status" character varying(16) NOT NULL DEFAULT 'active',
                "scopes" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "rateLimitPerMinute" integer,
                "expiresAt" TIMESTAMP WITH TIME ZONE,
                "lastUsedAt" TIMESTAMP WITH TIME ZONE,
                "createdByUserId" character varying(21),
                "revokedAt" TIMESTAMP WITH TIME ZONE,
                "revokedByUserId" character varying(21)
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_engage_api_key_platform" ON "engage_api_key" ("platformId")`)
        await queryRunner.query(`CREATE INDEX "idx_engage_api_key_project" ON "engage_api_key" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_engage_api_key_hashed_value" ON "engage_api_key" ("hashedValue")`)
        await queryRunner.query(`CREATE INDEX "idx_engage_api_key_platform_status" ON "engage_api_key" ("platformId", "status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_engage_api_key_platform_status"`)
        await queryRunner.query(`DROP INDEX "idx_engage_api_key_hashed_value"`)
        await queryRunner.query(`DROP INDEX "idx_engage_api_key_project"`)
        await queryRunner.query(`DROP INDEX "idx_engage_api_key_platform"`)
        await queryRunner.query(`DROP TABLE "engage_api_key"`)
    }
}
