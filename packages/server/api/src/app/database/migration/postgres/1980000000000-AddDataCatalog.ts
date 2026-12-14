import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddDataCatalog1980000000000 implements MigrationInterface {
    name = 'AddDataCatalog1980000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // data_catalog_source
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "data_catalog_source" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "connectionId" varchar(21),
                "connectionName" varchar(255) NOT NULL,
                "providerId" varchar(64) NOT NULL,
                "dbType" varchar(32) NOT NULL,
                "databaseName" varchar(255) NOT NULL,
                "schema" varchar(255),
                "status" varchar(16) NOT NULL DEFAULT 'PENDING',
                "lastScannedAt" timestamp with time zone,
                "tableCount" integer NOT NULL DEFAULT 0,
                "columnCount" integer NOT NULL DEFAULT 0,
                "errorMessage" text,
                CONSTRAINT "pk_dc_source" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_dc_source_project" ON "data_catalog_source" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_dc_source_connection" ON "data_catalog_source" ("connectionId")`)

        // data_catalog_column
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "data_catalog_column" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "sourceId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "tableName" varchar(255) NOT NULL,
                "columnName" varchar(255) NOT NULL,
                "dataType" varchar(32) NOT NULL,
                "rawType" varchar(128) NOT NULL,
                "nullable" boolean NOT NULL DEFAULT true,
                "isPrimaryKey" boolean NOT NULL DEFAULT false,
                "isForeignKey" boolean NOT NULL DEFAULT false,
                "foreignKeyTarget" varchar(512),
                "sampleValues" text,
                "distinctCount" integer,
                "nullPercent" real,
                "semanticDescription" text,
                "embedding" text,
                CONSTRAINT "pk_dc_column" PRIMARY KEY ("id"),
                CONSTRAINT "fk_dc_column_source" FOREIGN KEY ("sourceId") REFERENCES "data_catalog_source"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_dc_column_source" ON "data_catalog_column" ("sourceId")`)
        await queryRunner.query(`CREATE INDEX "idx_dc_column_project" ON "data_catalog_column" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_dc_column_source_table" ON "data_catalog_column" ("sourceId", "tableName")`)

        // Try to add pgvector index on embedding column (same pattern as knowledge base)
        try {
            await queryRunner.query(`SAVEPOINT pgvector_dc_check`)
            await queryRunner.query(`ALTER TABLE "data_catalog_column" ALTER COLUMN "embedding" TYPE vector(1536) USING embedding::vector(1536)`)
            await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_dc_column_embedding" ON "data_catalog_column" USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)`)
            await queryRunner.query(`RELEASE SAVEPOINT pgvector_dc_check`)
        } catch {
            await queryRunner.query(`ROLLBACK TO SAVEPOINT pgvector_dc_check`)
            // pgvector not available — embedding stays as text, semantic search uses application-level cosine
        }

        // data_entity_link
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "data_entity_link" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "sourceAColumnId" varchar(21) NOT NULL,
                "sourceBColumnId" varchar(21) NOT NULL,
                "confidence" real NOT NULL DEFAULT 0,
                "status" varchar(16) NOT NULL DEFAULT 'auto',
                "method" varchar(32) NOT NULL DEFAULT 'embedding',
                "valueOverlapPercent" real,
                "notes" text,
                CONSTRAINT "pk_entity_link" PRIMARY KEY ("id"),
                CONSTRAINT "fk_entity_link_col_a" FOREIGN KEY ("sourceAColumnId") REFERENCES "data_catalog_column"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_entity_link_col_b" FOREIGN KEY ("sourceBColumnId") REFERENCES "data_catalog_column"("id") ON DELETE CASCADE,
                CONSTRAINT "uq_entity_link_pair" UNIQUE ("sourceAColumnId", "sourceBColumnId")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_entity_link_project" ON "data_entity_link" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_entity_link_col_a" ON "data_entity_link" ("sourceAColumnId")`)
        await queryRunner.query(`CREATE INDEX "idx_entity_link_col_b" ON "data_entity_link" ("sourceBColumnId")`)

        // data_relationship
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "data_relationship" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "fromSourceId" varchar(21) NOT NULL,
                "fromTableName" varchar(255) NOT NULL,
                "fromColumnName" varchar(255) NOT NULL,
                "toSourceId" varchar(21) NOT NULL,
                "toTableName" varchar(255) NOT NULL,
                "toColumnName" varchar(255) NOT NULL,
                "relationshipType" varchar(16) NOT NULL DEFAULT 'fk',
                "confidence" real NOT NULL DEFAULT 1.0,
                "entityLinkId" varchar(21),
                CONSTRAINT "pk_data_relationship" PRIMARY KEY ("id"),
                CONSTRAINT "fk_dr_from_source" FOREIGN KEY ("fromSourceId") REFERENCES "data_catalog_source"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_dr_to_source" FOREIGN KEY ("toSourceId") REFERENCES "data_catalog_source"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_dr_entity_link" FOREIGN KEY ("entityLinkId") REFERENCES "data_entity_link"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_dr_project" ON "data_relationship" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_dr_from" ON "data_relationship" ("fromSourceId", "fromTableName")`)
        await queryRunner.query(`CREATE INDEX "idx_dr_to" ON "data_relationship" ("toSourceId", "toTableName")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "data_relationship"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "data_entity_link"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "data_catalog_column"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "data_catalog_source"`)
    }
}
