import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 2 PR #1c — scopes `app_connection` to a home location.
 *
 * Connections use `projectIds` (text array) rather than scalar
 * `projectId`, so the standard `ensure_location_id()` trigger can't
 * resolve a default. A variant trigger function reads
 * `NEW."projectIds"[1]` (Postgres arrays are 1-indexed) and resolves
 * the oldest active location for that project.
 *
 * Semantic decision (founder, 2026-04-20): each connection has ONE
 * home location. To use the same OAuth in a second location, create a
 * new connection record there. This matches the per-location API key
 * model from PR #570.
 *
 * This does NOT change the `projectIds` array — multi-project
 * connection sharing still works; we just pin each connection to a
 * home location for location-scoped queries + UI filtering.
 */
export class AddLocationIdToAppConnection2390000000000 implements MigrationInterface {
    name = 'AddLocationIdToAppConnection2390000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Dedicated trigger function for rows with projectIds (array)
        // instead of projectId (scalar).
        await queryRunner.query(`
            CREATE OR REPLACE FUNCTION ensure_location_id_from_projectids() RETURNS trigger
            LANGUAGE plpgsql AS $$
            DECLARE
                first_project_id TEXT;
            BEGIN
                IF NEW."locationId" IS NULL
                   AND NEW."projectIds" IS NOT NULL
                   AND array_length(NEW."projectIds", 1) > 0
                THEN
                    first_project_id := NEW."projectIds"[1];
                    SELECT id INTO NEW."locationId"
                    FROM "location"
                    WHERE "projectId" = first_project_id AND status = 'active'
                    ORDER BY created ASC
                    LIMIT 1;

                    IF NEW."locationId" IS NULL THEN
                        RAISE EXCEPTION
                            'No active location found for projectId % (from projectIds[1])',
                            first_project_id;
                    END IF;
                END IF;
                RETURN NEW;
            END;
            $$;
        `)

        // Add the column (nullable during backfill).
        await queryRunner.query(
            `ALTER TABLE "app_connection" ADD COLUMN IF NOT EXISTS "locationId" character varying(21)`,
        )

        // Backfill: each connection's locationId = oldest active location
        // for the first project in its projectIds array.
        await queryRunner.query(`
            UPDATE "app_connection" ac
            SET "locationId" = (
                SELECT l.id
                FROM "location" l
                WHERE l."projectId" = ac."projectIds"[1]
                  AND l.status = 'active'
                ORDER BY l.created ASC
                LIMIT 1
            )
            WHERE ac."locationId" IS NULL
              AND ac."projectIds" IS NOT NULL
              AND array_length(ac."projectIds", 1) > 0
        `)

        // Install the array-aware trigger.
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_app_connection" ON "app_connection"`,
        )
        await queryRunner.query(`
            CREATE TRIGGER "trg_ensure_location_id_app_connection"
            BEFORE INSERT ON "app_connection"
            FOR EACH ROW
            EXECUTE FUNCTION ensure_location_id_from_projectids()
        `)

        // Index + FK. ON DELETE CASCADE — deleting a location removes
        // every connection that had it as home. Matches PR #579/#588 policy:
        // a location owns its work; wiping the location wipes the work.
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "idx_app_connection_location" ON "app_connection" ("locationId")`,
        )
        await queryRunner.query(`
            ALTER TABLE "app_connection"
            ADD CONSTRAINT "fk_app_connection_location"
            FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
        `)

        // Enforce NOT NULL — every connection now has a home location.
        await queryRunner.query(
            `ALTER TABLE "app_connection" ALTER COLUMN "locationId" SET NOT NULL`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DROP TRIGGER IF EXISTS "trg_ensure_location_id_app_connection" ON "app_connection"`,
        )
        await queryRunner.query(
            `ALTER TABLE "app_connection" DROP CONSTRAINT IF EXISTS "fk_app_connection_location"`,
        )
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_app_connection_location"`)
        await queryRunner.query(
            `ALTER TABLE "app_connection" DROP COLUMN IF EXISTS "locationId"`,
        )
        await queryRunner.query(`DROP FUNCTION IF EXISTS ensure_location_id_from_projectids()`)
    }
}
