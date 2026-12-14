import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * SQLite counterpart to AddLocationIdToAppConnection2390000000000.
 *
 * SQLite stores array columns as JSON-serialized strings, not native
 * arrays — TypeORM's `array: true` on a String column becomes a TEXT
 * column holding JSON like `["p1","p2"]`. For the backfill we
 * `json_extract(projectIds, '$[0]')` to pull the first projectId.
 *
 * Stays nullable + trigger-free — community/dev only; Postgres is the
 * enforcement path.
 */
export class AddLocationIdToAppConnectionSqlite2390000000000 implements MigrationInterface {
    name = 'AddLocationIdToAppConnectionSqlite2390000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const columnExists = async (table: string, column: string): Promise<boolean> => {
            const rows = await queryRunner.query(`PRAGMA table_info("${table}")`)
            return Array.isArray(rows) && rows.some((r: { name: string }) => r.name === column)
        }

        if (!(await columnExists('app_connection', 'locationId'))) {
            await queryRunner.query(
                `ALTER TABLE "app_connection" ADD COLUMN "locationId" varchar(21)`,
            )
        }

        await queryRunner.query(`
            UPDATE "app_connection"
            SET "locationId" = (
                SELECT l."id"
                FROM "location" l
                WHERE l."projectId" = json_extract("app_connection"."projectIds", '$[0]')
                  AND l."status" = 'active'
                ORDER BY l."created" ASC
                LIMIT 1
            )
            WHERE "locationId" IS NULL
              AND json_extract("projectIds", '$[0]') IS NOT NULL
        `)

        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "idx_app_connection_location" ON "app_connection" ("locationId")`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_app_connection_location"`)
        // SQLite can't drop columns on older versions — leave in place.
    }
}
