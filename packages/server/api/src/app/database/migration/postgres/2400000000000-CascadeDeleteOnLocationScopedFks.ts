import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Flips every location FK added in PRs #579, #588, #589 from
 * ON DELETE SET NULL to ON DELETE CASCADE.
 *
 * Founder decision 2026-04-20: deleting a location must delete
 * everything that lived in it. SET NULL either stranded rows (on
 * tables where locationId is nullable) or silently blocked deletes
 * (on NOT NULL tables — the SET NULL attempt fails the constraint).
 *
 * Editing the original migration files doesn't help — the ALTER
 * CONSTRAINT statements only re-run on fresh databases. This migration
 * drops and recreates each FK on live databases so existing tenants
 * get the new semantic too.
 */
const SCOPED_FKS: Array<{ table: string; fkName: string }> = [
    // PR #579 — 7 core tables
    { table: 'flow', fkName: 'fk_flow_location' },
    { table: 'chatbot', fkName: 'fk_chatbot_location' },
    { table: 'clawdbot_engagement_rule', fkName: 'fk_engagement_rule_location' },
    { table: 'clawdbot_contact', fkName: 'fk_contact_location' },
    { table: 'clawdbot_engagement_dispatch_log', fkName: 'fk_dispatch_log_location' },
    { table: 'clawdbot_message_template', fkName: 'fk_message_template_location' },
    { table: 'clawdbot_channel', fkName: 'fk_channel_location' },

    // PR #588 — 18 extended tables
    { table: 'clawdbot_agent_credential', fkName: 'fk_agent_credential_location' },
    { table: 'knowledge_base', fkName: 'fk_knowledge_base_location' },
    { table: 'knowledge_base_document', fkName: 'fk_kb_document_location' },
    { table: 'knowledge_base_chunk', fkName: 'fk_kb_chunk_location' },
    { table: 'knowledge_base_folder', fkName: 'fk_kb_folder_location' },
    { table: 'clawdbot_memory_item', fkName: 'fk_memory_item_location' },
    { table: 'agent_user_profile', fkName: 'fk_agent_user_profile_location' },
    { table: 'clawdbot_chat_identity', fkName: 'fk_chat_identity_location' },
    { table: 'data_catalog_source', fkName: 'fk_data_catalog_source_location' },
    { table: 'data_catalog_column', fkName: 'fk_data_catalog_column_location' },
    { table: 'data_relationship', fkName: 'fk_data_relationship_location' },
    { table: 'clawdbot_media_asset', fkName: 'fk_media_asset_location' },
    { table: 'document_template', fkName: 'fk_document_template_location' },
    { table: 'clawdbot_engagement_execution', fkName: 'fk_engagement_execution_location' },
    { table: 'voice_call', fkName: 'fk_voice_call_location' },
    { table: 'phone_number', fkName: 'fk_phone_number_location' },
    { table: 'scheduled_task', fkName: 'fk_scheduled_task_location' },

    // PR #589 — app_connection
    { table: 'app_connection', fkName: 'fk_app_connection_location' },
]

export class CascadeDeleteOnLocationScopedFks2400000000000 implements MigrationInterface {
    name = 'CascadeDeleteOnLocationScopedFks2400000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const { table, fkName } of SCOPED_FKS) {
            // DROP + ADD is the only way to change ON DELETE semantics on
            // an existing FK in Postgres (no ALTER CONSTRAINT ... ON DELETE).
            await queryRunner.query(
                `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${fkName}"`,
            )
            await queryRunner.query(`
                ALTER TABLE "${table}"
                ADD CONSTRAINT "${fkName}"
                FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
            `)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { table, fkName } of [...SCOPED_FKS].reverse()) {
            await queryRunner.query(
                `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${fkName}"`,
            )
            await queryRunner.query(`
                ALTER TABLE "${table}"
                ADD CONSTRAINT "${fkName}"
                FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE SET NULL
            `)
        }
    }
}
