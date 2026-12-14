import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * SQLite counterpart to AddLocationIdToScopedEntities2350000000000.
 *
 * SQLite-specific behavior:
 * - No procedural blocks. Default-location creation uses a single INSERT ... SELECT.
 * - FK constraints via ALTER TABLE ADD COLUMN ... REFERENCES are only enforced
 *   when PRAGMA foreign_keys = ON; we skip the constraint here to keep the
 *   migration mechanical. Postgres is authoritative for production.
 * - Down migrations can't drop columns in older SQLite versions (< 3.35), so
 *   we leave the columns in place on rollback and only drop indexes.
 */
const SCOPED_TABLES: Array<{ table: string; indexName: string }> = [
    { table: 'flow', indexName: 'idx_flow_location' },
    { table: 'chatbot', indexName: 'idx_chatbot_location' },
    { table: 'clawdbot_engagement_rule', indexName: 'idx_engagement_rule_location' },
    { table: 'clawdbot_contact', indexName: 'idx_contact_location' },
    { table: 'clawdbot_engagement_dispatch_log', indexName: 'idx_dispatch_log_location' },
    { table: 'clawdbot_message_template', indexName: 'idx_message_template_location' },
    { table: 'clawdbot_channel', indexName: 'idx_channel_location' },
]

export class AddLocationIdToScopedEntitiesSqlite2350000000000 implements MigrationInterface {
    name = 'AddLocationIdToScopedEntitiesSqlite2350000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Step 1: ensure every project has at least one active location.
        // lower(hex(randomblob(16))) -> 32 hex chars; take first 21 for nanoid-shaped id.
        await queryRunner.query(`
            INSERT INTO "location"
                ("id", "created", "updated", "projectId", "parentLocationId",
                 "name", "type", "externalId", "metadata", "timezone", "address", "status")
            SELECT
                substr(lower(hex(randomblob(16))), 1, 21),
                datetime('now'),
                datetime('now'),
                p."id",
                NULL,
                'Default',
                'default',
                NULL,
                '{"source":"phase_2_backfill"}',
                NULL,
                NULL,
                'active'
            FROM "project" p
            WHERE NOT EXISTS (
                SELECT 1 FROM "location" l
                WHERE l."projectId" = p."id" AND l."status" = 'active'
            )
        `)

        const columnExists = async (table: string, column: string): Promise<boolean> => {
            const rows = await queryRunner.query(`PRAGMA table_info("${table}")`)
            return Array.isArray(rows) && rows.some((r: { name: string }) => r.name === column)
        }

        for (const { table, indexName } of SCOPED_TABLES) {
            if (!(await columnExists(table, 'locationId'))) {
                await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN "locationId" varchar(21)`)
            }

            await queryRunner.query(`
                UPDATE "${table}"
                SET "locationId" = (
                    SELECT l."id"
                    FROM "location" l
                    WHERE l."projectId" = "${table}"."projectId"
                      AND l."status" = 'active'
                    ORDER BY l."created" ASC
                    LIMIT 1
                )
                WHERE "locationId" IS NULL
            `)

            await queryRunner.query(
                `CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}" ("locationId")`,
            )
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { indexName } of [...SCOPED_TABLES].reverse()) {
            await queryRunner.query(`DROP INDEX IF EXISTS "${indexName}"`)
        }
        // SQLite can't drop columns on older versions. Leave them; the next
        // up() is idempotent via PRAGMA table_info checks.

        await queryRunner.query(`
            DELETE FROM "location"
            WHERE json_extract(metadata, '$.source') = 'phase_2_backfill'
        `)
    }
}
