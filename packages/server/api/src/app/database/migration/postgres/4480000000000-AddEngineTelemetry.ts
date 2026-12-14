import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Anonymous engine telemetry.
 *
 * Holds utilisation metadata only — every column is a number, a bounded
 * enum-ish string, or an identifier the device minted. Nothing here can carry
 * memory content, search queries, secret names, file paths or project names,
 * and both the engine's event type and the ingest service enforce that on the
 * way in.
 *
 * `customerId` is nullable on purpose: an install is unlinkable until it
 * activates a licence, and this column is the schema-level record of that
 * promise.
 */
export class AddEngineTelemetry4480000000000 implements MigrationInterface {
    name = 'AddEngineTelemetry4480000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "engine_telemetry_event" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "schemaVersion" integer NOT NULL DEFAULT 1,
                "installId" character varying(64) NOT NULL,
                "customerId" character varying(21),
                "name" character varying(64) NOT NULL,
                "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "engineVersion" character varying(32) NOT NULL,
                "os" character varying(32) NOT NULL,
                "arch" character varying(32) NOT NULL,
                "tier" character varying(32) NOT NULL DEFAULT 'free',
                "toolCount" integer NOT NULL DEFAULT 0,
                "tools" jsonb NOT NULL DEFAULT '[]',
                "memoryCountBucket" character varying(32) NOT NULL DEFAULT 'zero',
                "daysSinceInstall" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_engine_telemetry_event" PRIMARY KEY ("id")
            )
        `)

        // The funnel query: everything one install ever did, in order.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engine_telemetry_install"
            ON "engine_telemetry_event" ("installId", "occurredAt")
        `)

        // Erasure by customer, and the "which installs are this customer's"
        // join once they have activated.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engine_telemetry_customer"
            ON "engine_telemetry_event" ("customerId", "occurredAt")
        `)

        // Counting one milestone across every install.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engine_telemetry_name"
            ON "engine_telemetry_event" ("name", "occurredAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_engine_telemetry_name"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_engine_telemetry_customer"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_engine_telemetry_install"')
        await queryRunner.query('DROP TABLE IF EXISTS "engine_telemetry_event"')
    }
}
