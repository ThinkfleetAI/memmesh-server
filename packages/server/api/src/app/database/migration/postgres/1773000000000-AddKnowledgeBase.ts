import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddKnowledgeBase1773000000000 implements MigrationInterface {
    name = 'AddKnowledgeBase1773000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        let hasVector = false
        try {
            await queryRunner.query('SAVEPOINT pgvector_check')
            await queryRunner.query('CREATE EXTENSION IF NOT EXISTS vector')
            await queryRunner.query('RELEASE SAVEPOINT pgvector_check')
            hasVector = true
        }
        catch {
            await queryRunner.query('ROLLBACK TO SAVEPOINT pgvector_check')
            // pgvector extension not installed — embedding column will use text type
            // Vector search won't work, but the rest of the app functions normally
        }

        const embeddingColumnType = hasVector ? 'vector' : 'text'

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "description" character varying,
                "embeddingProvider" character varying NOT NULL,
                "embeddingModel" character varying NOT NULL,
                "embeddingDimension" integer NOT NULL,
                "chunkSize" integer NOT NULL DEFAULT 512,
                "chunkOverlap" integer NOT NULL DEFAULT 50,
                "documentCount" integer NOT NULL DEFAULT 0,
                "chunkCount" integer NOT NULL DEFAULT 0,
                CONSTRAINT "PK_knowledge_base" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base"
                ADD CONSTRAINT "fk_knowledge_base_project_id"
                FOREIGN KEY ("projectId") REFERENCES "project" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_knowledge_base_project_id" ON "knowledge_base" ("projectId")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_document" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "knowledgeBaseId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "fileId" character varying(21),
                "fileName" character varying NOT NULL,
                "fileSize" integer NOT NULL,
                "mimeType" character varying NOT NULL,
                "status" character varying NOT NULL DEFAULT 'PENDING',
                "chunkCount" integer NOT NULL DEFAULT 0,
                "errorMessage" character varying,
                CONSTRAINT "PK_knowledge_base_document" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_document"
                ADD CONSTRAINT "fk_kb_document_knowledge_base_id"
                FOREIGN KEY ("knowledgeBaseId") REFERENCES "knowledge_base" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_document"
                ADD CONSTRAINT "fk_kb_document_file_id"
                FOREIGN KEY ("fileId") REFERENCES "file" ("id")
                ON DELETE SET NULL ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_document_knowledge_base_id" ON "knowledge_base_document" ("knowledgeBaseId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_document_project_id" ON "knowledge_base_document" ("projectId")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_chunk" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "knowledgeBaseId" character varying(21) NOT NULL,
                "documentId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "content" text NOT NULL,
                "chunkIndex" integer NOT NULL,
                "tokenCount" integer,
                "embedding" ${embeddingColumnType},
                CONSTRAINT "PK_knowledge_base_chunk" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_chunk"
                ADD CONSTRAINT "fk_kb_chunk_knowledge_base_id"
                FOREIGN KEY ("knowledgeBaseId") REFERENCES "knowledge_base" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_chunk"
                ADD CONSTRAINT "fk_kb_chunk_document_id"
                FOREIGN KEY ("documentId") REFERENCES "knowledge_base_document" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_chunk_document_id" ON "knowledge_base_chunk" ("documentId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_chunk_knowledge_base_id" ON "knowledge_base_chunk" ("knowledgeBaseId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_chunk_project_id" ON "knowledge_base_chunk" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_chunk_project_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_chunk_knowledge_base_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_chunk_document_id"')
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base_chunk"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_document_project_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_document_knowledge_base_id"')
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base_document"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_knowledge_base_project_id"')
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base"')
    }
}
