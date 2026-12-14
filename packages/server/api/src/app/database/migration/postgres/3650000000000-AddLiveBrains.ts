import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Live/skeleton brains (two-brain skeleton design, P2 #212).
 *
 * - brain.type: 'knowledge' (default) | 'live'. Every existing brain stays a
 *   knowledge brain — no behaviour change until a brain is created as 'live'.
 * - brain.credentialMode: who supplies the connector credential for a live
 *   brain ('consumer_byo' | 'seller_provided'); null for knowledge brains.
 *   First-class column (settlement-adjacent, per §11.3).
 * - brain_connector_source: a live brain's declarative http|mcp sources
 *   (§11.4). `spec` is the ConnectorSource config; `connectionId` refs the
 *   app_connection credential; refresh bookkeeping tracks incremental pulls.
 */
export class AddLiveBrains3650000000000 implements MigrationInterface {
    name = 'AddLiveBrains3650000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain"
        ADD COLUMN "type" varchar(32) NOT NULL DEFAULT 'knowledge',
        ADD COLUMN "credentialMode" varchar(32)
    `)

        await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "brain_connector_source" (
        "id"             varchar(21)  NOT NULL PRIMARY KEY,
        "created"        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated"        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "projectId"      varchar(21)  NOT NULL,
        "brainId"        varchar(21)  NOT NULL,
        "name"           varchar(256) NOT NULL,
        "sourceType"     varchar(16)  NOT NULL,
        "spec"           jsonb        NOT NULL,
        "connectionId"   varchar(21),
        "status"         varchar(16)  NOT NULL DEFAULT 'active',
        "lastRefreshAt"  TIMESTAMP WITH TIME ZONE,
        "lastCursor"     varchar(1024),
        "lastError"      text
      )
    `)
        await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_brain_connector_source_brain"
        ON "brain_connector_source" ("brainId")
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "brain_connector_source"`)
        await queryRunner.query(`
      ALTER TABLE "brain"
        DROP COLUMN IF EXISTS "credentialMode",
        DROP COLUMN IF EXISTS "type"
    `)
    }
}
