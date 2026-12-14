import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Drop the `ensure_location_id` BEFORE INSERT trigger on the flow-canvas
 * tables that still carry it (`flow`, `app_connection`).
 *
 * Why this exists
 * ---------------
 * Migration 2350/2380 installed a trigger on every location-scoped table
 * that refuses INSERTs when no active `location` row exists for the project.
 * memory.thinkfleet.ai stripped the locations module — there are no
 * locations — and #3440 already removed the trigger from the memory tables.
 * The restored flow canvas (Phase 1) reinstates flow creation, and
 * Activepieces flows/connections are project-scoped (never location-scoped),
 * so `INSERT INTO "flow"` was hitting:
 *
 *   No active location found for projectId <pid>   (P0001, ensure_location_id)
 *
 * Only `flow` and `app_connection` currently carry the trigger among the
 * flow-canvas tables (verified against the QA DB). The `locationId` column
 * stays (harmless — inserts leave it NULL); only the trigger is removed.
 */
export class DropLocationTriggerOnFlowTables4300000000000 implements MigrationInterface {
    name = 'DropLocationTriggerOnFlowTables4300000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_flow" ON "flow"`,
        )
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_app_connection" ON "app_connection"`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Re-install using the ensure_location_id() function from #2380.
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_flow"
            BEFORE INSERT ON "flow"
            FOR EACH ROW EXECUTE FUNCTION ensure_location_id()
        `)
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_app_connection"
            BEFORE INSERT ON "app_connection"
            FOR EACH ROW EXECUTE FUNCTION ensure_location_id()
        `)
    }
}
