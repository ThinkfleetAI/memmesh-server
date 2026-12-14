import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngageApiKeySqlite2300000000000 implements MigrationInterface {
    name = 'AddEngageApiKeySqlite2300000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "engage_api_key" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "displayName" varchar(128) NOT NULL,
                "hashedValue" varchar(128) NOT NULL,
                "truncatedValue" varchar(16) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'active',
                "scopes" text NOT NULL DEFAULT '[]',
                "rateLimitPerMinute" integer,
                "expiresAt" datetime,
                "lastUsedAt" datetime,
                "createdByUserId" varchar(21),
                "revokedAt" datetime,
                "revokedByUserId" varchar(21)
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
