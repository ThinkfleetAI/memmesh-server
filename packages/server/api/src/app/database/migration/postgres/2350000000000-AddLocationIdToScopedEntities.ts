import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 2 foundation of location scoping (see PR #566 for phase 1).
 *
 * 1. For every project with no active location, create a "Default"
 *    location so existing rows have somewhere to land.
 * 2. Add a "locationId" column + index + FK to each scoped table.
 * 3. Backfill "locationId" to the project's oldest active location
 *    (the Default we just created, or a pre-existing one).
 * 4. Install a BEFORE INSERT trigger that auto-fills "locationId"
 *    from the project's default when NULL — so legacy code paths
 *    keep inserting, new code can pass locationId explicitly.
 * 5. Flip the column to NOT NULL.
 *
 * Enforcement is at the DB layer via trigger + NOT NULL. Per-entity
 * follow-up PRs update services to pass locationId explicitly from
 * the active-location context (overriding the default fallback).
 */
const SCOPED_TABLES: Array<{ table: string; fkName: string; indexName: string }> = [
    { table: 'flow', fkName: 'fk_flow_location', indexName: 'idx_flow_location' },
    { table: 'chatbot', fkName: 'fk_chatbot_location', indexName: 'idx_chatbot_location' },
    {
        table: 'clawdbot_engagement_rule',
        fkName: 'fk_engagement_rule_location',
        indexName: 'idx_engagement_rule_location',
    },
    { table: 'clawdbot_contact', fkName: 'fk_contact_location', indexName: 'idx_contact_location' },
    {
        table: 'clawdbot_engagement_dispatch_log',
        fkName: 'fk_dispatch_log_location',
        indexName: 'idx_dispatch_log_location',
    },
    {
        table: 'clawdbot_message_template',
        fkName: 'fk_message_template_location',
        indexName: 'idx_message_template_location',
    },
    { table: 'clawdbot_channel', fkName: 'fk_channel_location', indexName: 'idx_channel_location' },
]

export class AddLocationIdToScopedEntities2350000000000 implements MigrationInterface {
    name = 'AddLocationIdToScopedEntities2350000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Step 1: ensure every project has at least one active location.
        await queryRunner.query(`
            DO $$
            DECLARE p RECORD;
            DECLARE new_location_id TEXT;
            BEGIN
                FOR p IN
                    SELECT id FROM "project"
                    WHERE NOT EXISTS (
                        SELECT 1 FROM "location"
                        WHERE "location"."projectId" = "project".id
                          AND "location".status = 'active'
                    )
                LOOP
                    new_location_id := SUBSTRING(MD5(RANDOM()::text || p.id), 1, 21);
                    INSERT INTO "location"
                        (id, created, updated, "projectId", "parentLocationId",
                         name, type, "externalId", metadata, timezone, address, status)
                    VALUES (
                        new_location_id, NOW(), NOW(), p.id, NULL,
                        'Default', 'default', NULL,
                        jsonb_build_object('source', 'phase_2_backfill'),
                        NULL, NULL, 'active'
                    );
                END LOOP;
            END $$;
        `)

        // Step 2: install the trigger function used by every scoped table.
        // When an insert arrives without locationId, resolve it from the
        // project's default (oldest active location). Raises if the project
        // has no active location — that's a bug we want loud.
        await queryRunner.query(`
            CREATE OR REPLACE FUNCTION ensure_location_id() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW."locationId" IS NULL THEN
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

        for (const { table, fkName, indexName } of SCOPED_TABLES) {
            // Step 3: add locationId column (nullable during backfill).
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "locationId" character varying(21)`,
            )

            // Step 4: backfill to the project's oldest active location.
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
            `)

            // Step 5: install BEFORE INSERT trigger that auto-fills
            // locationId from the project's default when callers omit it.
            await queryRunner.query(
                `DROP TRIGGER IF EXISTS "trg_ensure_location_id_${table}" ON "${table}"`,
            )
            await queryRunner.query(`
                CREATE TRIGGER "trg_ensure_location_id_${table}"
                BEFORE INSERT ON "${table}"
                FOR EACH ROW
                EXECUTE FUNCTION ensure_location_id()
            `)

            // Step 6: index + FK. ON DELETE SET NULL prevents cascading
            // deletes; a deleted location strands rows (a later PR can
            // re-parent them to the project default if needed).
            await queryRunner.query(
                `CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}" ("locationId")`,
            )
            await queryRunner.query(`
                ALTER TABLE "${table}"
                ADD CONSTRAINT "${fkName}"
                FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE SET NULL
            `)

            // Step 7: enforce NOT NULL now that trigger + backfill guarantee
            // every existing and future row has a locationId.
            await queryRunner.query(
                `ALTER TABLE "${table}" ALTER COLUMN "locationId" SET NOT NULL`,
            )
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

        await queryRunner.query(`DROP FUNCTION IF EXISTS ensure_location_id()`)

        // Remove default locations we created. Keyed by metadata tag so we
        // don't nuke locations added through the UI.
        await queryRunner.query(`
            DELETE FROM "location"
            WHERE metadata->>'source' = 'phase_2_backfill'
        `)
    }
}
