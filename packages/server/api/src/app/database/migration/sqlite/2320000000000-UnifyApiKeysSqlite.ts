import { MigrationInterface, QueryRunner } from 'typeorm'

export class UnifyApiKeysSqlite2320000000000 implements MigrationInterface {
    name = 'UnifyApiKeysSqlite2320000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "engage_api_key"`)

        // SQLite doesn't support multi-column ALTER in one statement. Do each column one-by-one.
        const columnExists = async (column: string): Promise<boolean> => {
            const rows = await queryRunner.query(`PRAGMA table_info("flobyte_api_key")`)
            return Array.isArray(rows) && rows.some((r: { name: string }) => r.name === column)
        }

        if (!(await columnExists('locationId'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "locationId" varchar(21)`)
        }
        if (!(await columnExists('rateLimitPerMinute'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "rateLimitPerMinute" integer`)
        }
        if (!(await columnExists('expiresAt'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "expiresAt" datetime`)
        }
        if (!(await columnExists('status'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "status" varchar(16) NOT NULL DEFAULT 'active'`)
        }
        if (!(await columnExists('revokedAt'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "revokedAt" datetime`)
        }
        if (!(await columnExists('revokedByUserId'))) {
            await queryRunner.query(`ALTER TABLE "flobyte_api_key" ADD COLUMN "revokedByUserId" varchar(21)`)
        }

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_flobyte_api_key_location" ON "flobyte_api_key" ("locationId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_flobyte_api_key_platform_status" ON "flobyte_api_key" ("platformId", "status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_api_key_platform_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_api_key_location"`)
        // SQLite doesn't drop columns easily. For rollback symmetry, we leave them in place.
    }
}
