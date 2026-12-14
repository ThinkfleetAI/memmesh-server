import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 2 PR #1b — extends location scoping (established in
 * 2350000000000-AddLocationIdToScopedEntities) to the remaining
 * location-linked entities behind sidebar items: connections,
 * browser credentials, browser runs, knowledge base, memory,
 * data catalog, media, documents, engagement executions,
 * voice calls, phone numbers, scheduled tasks.
 *
 * Same pattern as #2350…:
 *   1. Re-declare ensure_location_id() trigger function idempotently
 *      (so this PR works independent of #2350's merge order; both
 *      CREATE OR REPLACE the same function).
 *   2. Per scoped table:
 *      - ADD COLUMN IF NOT EXISTS "locationId"
 *      - Backfill from project's oldest active location
 *      - CREATE INDEX, ADD FK (ON DELETE CASCADE)
 *      - Install BEFORE INSERT trigger
 *      - If projectId is NOT NULL on the table → SET locationId NOT NULL.
 *        If projectId is nullable → leave locationId nullable (rows
 *        with no project have no location to belong to).
 *
 * Deliberately omits `app_connection`: it uses `projectIds` (array),
 * not a singular projectId, so the trigger function needs a different
 * resolver. Handled in a separate PR.
 */
const SCOPED_TABLES: Array<{
    table: string
    fkName: string
    indexName: string
    enforceNotNull: boolean
}> = [
    // Browser / MCP infra
    {
        table: 'clawdbot_agent_credential',
        fkName: 'fk_agent_credential_location',
        indexName: 'idx_agent_credential_location',
        enforceNotNull: true,
    },
    // Knowledge base
    {
        table: 'knowledge_base',
        fkName: 'fk_knowledge_base_location',
        indexName: 'idx_knowledge_base_location',
        enforceNotNull: true,
    },
    {
        table: 'knowledge_base_document',
        fkName: 'fk_kb_document_location',
        indexName: 'idx_kb_document_location',
        enforceNotNull: true,
    },
    {
        table: 'knowledge_base_chunk',
        fkName: 'fk_kb_chunk_location',
        indexName: 'idx_kb_chunk_location',
        enforceNotNull: true,
    },
    {
        table: 'knowledge_base_folder',
        fkName: 'fk_kb_folder_location',
        indexName: 'idx_kb_folder_location',
        enforceNotNull: true,
    },
    // Memory
    {
        table: 'clawdbot_memory_item',
        fkName: 'fk_memory_item_location',
        indexName: 'idx_memory_item_location',
        // projectId is nullable on memory_item (user-scoped memories
        // live without a project) — keep locationId nullable to match.
        enforceNotNull: false,
    },
    {
        table: 'agent_user_profile',
        fkName: 'fk_agent_user_profile_location',
        indexName: 'idx_agent_user_profile_location',
        enforceNotNull: true,
    },
    {
        table: 'clawdbot_chat_identity',
        fkName: 'fk_chat_identity_location',
        indexName: 'idx_chat_identity_location',
        enforceNotNull: true,
    },
    // Data catalog
    {
        table: 'data_catalog_source',
        fkName: 'fk_data_catalog_source_location',
        indexName: 'idx_data_catalog_source_location',
        enforceNotNull: true,
    },
    {
        table: 'data_catalog_column',
        fkName: 'fk_data_catalog_column_location',
        indexName: 'idx_data_catalog_column_location',
        enforceNotNull: true,
    },
    {
        table: 'data_relationship',
        fkName: 'fk_data_relationship_location',
        indexName: 'idx_data_relationship_location',
        enforceNotNull: true,
    },
    // Media + documents
    {
        table: 'clawdbot_media_asset',
        fkName: 'fk_media_asset_location',
        indexName: 'idx_media_asset_location',
        enforceNotNull: true,
    },
    {
        table: 'document_template',
        fkName: 'fk_document_template_location',
        indexName: 'idx_document_template_location',
        enforceNotNull: true,
    },
    // Engagement execution (child of rule + dispatch)
    {
        table: 'clawdbot_engagement_execution',
        fkName: 'fk_engagement_execution_location',
        indexName: 'idx_engagement_execution_location',
        enforceNotNull: true,
    },
    // Telephony
    {
        table: 'voice_call',
        fkName: 'fk_voice_call_location',
        indexName: 'idx_voice_call_location',
        enforceNotNull: true,
    },
    {
        table: 'phone_number',
        fkName: 'fk_phone_number_location',
        indexName: 'idx_phone_number_location',
        enforceNotNull: true,
    },
    // Schedules
    {
        table: 'scheduled_task',
        fkName: 'fk_scheduled_task_location',
        indexName: 'idx_scheduled_task_location',
        enforceNotNull: true,
    },
]

export class AddLocationIdToExtendedEntities2380000000000 implements MigrationInterface {
    name = 'AddLocationIdToExtendedEntities2380000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Re-declare the trigger function idempotently. Matches the
        // definition in 2350000000000-AddLocationIdToScopedEntities so
        // either migration can run first.
        await queryRunner.query(`
            CREATE OR REPLACE FUNCTION ensure_location_id() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW."locationId" IS NULL AND NEW."projectId" IS NOT NULL THEN
                    SELECT id INTO NEW."locationId"
                    FROM "location"
                    WHERE "projectId" = NEW."projectId" AND status = 'active'
                    ORDER BY created ASC
                    LIMIT 1;

                    IF NEW."locationId" IS NULL THEN
                        RAISE EXCEPTION
                            'No active location found for projectId %', NEW."projectId";
                    END IF;
                END IF;
                RETURN NEW;
            END;
            $$;
        `)

        for (const { table, fkName, indexName, enforceNotNull } of SCOPED_TABLES) {
            // Add locationId column (nullable during backfill).
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "locationId" character varying(21)`,
            )

            // Backfill to the project's oldest active location.
            // Rows with NULL projectId (memory_item) get NULL locationId,
            // which is correct — they're not location-scoped.
            await queryRunner.query(`
                UPDATE "${table}" t
                SET "locationId" = (
                    SELECT l.id
                    FROM "location" l
                    WHERE l."projectId" = t."projectId"
                      AND l.status = 'active'
                    ORDER BY l.created ASC
                    LIMIT 1
                )
                WHERE t."locationId" IS NULL
                  AND t."projectId" IS NOT NULL
            `)

            // BEFORE INSERT trigger — auto-fills locationId from the
            // project default when callers omit it.
            await queryRunner.query(
                `DROP TRIGGER IF EXISTS "trg_ensure_location_id_${table}" ON "${table}"`,
            )
            await queryRunner.query(`
                CREATE TRIGGER "trg_ensure_location_id_${table}"
                BEFORE INSERT ON "${table}"
                FOR EACH ROW
                EXECUTE FUNCTION ensure_location_id()
            `)

            // Index + FK. ON DELETE CASCADE — deleting a location removes
            // every scoped row inside it (matches founder model: a location
            // is an independent unit of work; wiping it wipes the work too).
            await queryRunner.query(
                `CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}" ("locationId")`,
            )
            await queryRunner.query(`
                ALTER TABLE "${table}"
                ADD CONSTRAINT "${fkName}"
                FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
            `)

            if (enforceNotNull) {
                await queryRunner.query(
                    `ALTER TABLE "${table}" ALTER COLUMN "locationId" SET NOT NULL`,
                )
            }
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { table, fkName, indexName } of [...SCOPED_TABLES].reverse()) {
            await queryRunner.query(
                `DROP TRIGGER IF EXISTS "trg_ensure_location_id_${table}" ON "${table}"`,
            )
            await queryRunner.query(
                `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${fkName}"`,
            )
            await queryRunner.query(`DROP INDEX IF EXISTS "${indexName}"`)
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "locationId"`)
        }
        // Don't DROP FUNCTION — 2350000000000 also uses it.
    }
}
