import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Drop the `ensure_location_id` BEFORE INSERT trigger on the three
 * memory-related tables that memory.thinkfleet.ai actually uses.
 *
 * Why this exists
 * ---------------
 * Migration 2380…AddLocationIdToExtendedEntities installed a trigger
 * on every multi-location-scoped table that refuses INSERTs when no
 * active `location` row exists for the project. memory.thinkfleet.ai
 * stripped the locations module entirely — there are no locations,
 * never will be — so every memory write was hitting:
 *
 *   13 INTERNAL: No active location found for projectId <pid>
 *
 * The `locationId` column stays in place (harmless; the inserts now
 * just leave it NULL). Only the trigger is removed.
 *
 * Scope
 * -----
 * Only the three memory-product tables are touched. The trigger on
 * the other tables from #2380 (knowledge_base*, data_catalog_*, voice,
 * phone, engagement_execution, etc.) is irrelevant here because those
 * tables aren't used in this product.
 */
export class DropLocationTriggerOnMemoryTables3440000000000 implements MigrationInterface {
    name = 'DropLocationTriggerOnMemoryTables3440000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_clawdbot_memory_item" ON "clawdbot_memory_item"`,
        )
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_agent_user_profile" ON "agent_user_profile"`,
        )
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_clawdbot_chat_identity" ON "clawdbot_chat_identity"`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Re-install the trigger using the function created in #2380.
        // The function itself is left intact — only the per-table
        // BEFORE INSERT trigger is added back.
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_clawdbot_memory_item"
            BEFORE INSERT ON "clawdbot_memory_item"
            FOR EACH ROW EXECUTE FUNCTION ensure_location_id()
        `)
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_agent_user_profile"
            BEFORE INSERT ON "agent_user_profile"
            FOR EACH ROW EXECUTE FUNCTION ensure_location_id()
        `)
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_clawdbot_chat_identity"
            BEFORE INSERT ON "clawdbot_chat_identity"
            FOR EACH ROW EXECUTE FUNCTION ensure_location_id()
        `)
    }
}
