import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * SQLite counterpart to AddLocationIdToExtendedEntities2380000000000.
 *
 * Adds `locationId` + index to each extended scoped table and backfills
 * from the project's oldest active location. SQLite stays nullable and
 * trigger-free — community/dev only; Postgres is the enforcement path.
 */
const SCOPED_TABLES: Array<{ table: string; indexName: string }> = [
    { table: 'clawdbot_agent_credential', indexName: 'idx_agent_credential_location' },
    { table: 'browser_task_run', indexName: 'idx_browser_task_run_location' },
    { table: 'knowledge_base', indexName: 'idx_knowledge_base_location' },
    { table: 'knowledge_base_document', indexName: 'idx_kb_document_location' },
    { table: 'knowledge_base_chunk', indexName: 'idx_kb_chunk_location' },
    { table: 'knowledge_base_folder', indexName: 'idx_kb_folder_location' },
    { table: 'clawdbot_memory_item', indexName: 'idx_memory_item_location' },
    { table: 'agent_user_profile', indexName: 'idx_agent_user_profile_location' },
    { table: 'clawdbot_chat_identity', indexName: 'idx_chat_identity_location' },
    { table: 'data_catalog_source', indexName: 'idx_data_catalog_source_location' },
    { table: 'data_catalog_column', indexName: 'idx_data_catalog_column_location' },
    { table: 'data_relationship', indexName: 'idx_data_relationship_location' },
    { table: 'clawdbot_media_asset', indexName: 'idx_media_asset_location' },
    { table: 'document_template', indexName: 'idx_document_template_location' },
    { table: 'clawdbot_engagement_execution', indexName: 'idx_engagement_execution_location' },
    { table: 'voice_call', indexName: 'idx_voice_call_location' },
    { table: 'phone_number', indexName: 'idx_phone_number_location' },
    { table: 'scheduled_task', indexName: 'idx_scheduled_task_location' },
]

export class AddLocationIdToExtendedEntitiesSqlite2380000000000 implements MigrationInterface {
    name = 'AddLocationIdToExtendedEntitiesSqlite2380000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const columnExists = async (table: string, column: string): Promise<boolean> => {
            const rows = await queryRunner.query(`PRAGMA table_info("${table}")`)
            return Array.isArray(rows) && rows.some((r: { name: string }) => r.name === column)
        }
        const tableExists = async (table: string): Promise<boolean> => {
            const rows = await queryRunner.query(
                `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
                [table],
            )
            return Array.isArray(rows) && rows.length > 0
        }

        for (const { table, indexName } of SCOPED_TABLES) {
            if (!(await tableExists(table))) continue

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
                  AND "projectId" IS NOT NULL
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
        // SQLite can't drop columns on older versions — leave them.
    }
}
