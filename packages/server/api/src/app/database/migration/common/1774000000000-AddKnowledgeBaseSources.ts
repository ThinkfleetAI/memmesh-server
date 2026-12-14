import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddKnowledgeBaseSources1774000000000 implements MigrationInterface {
    name = 'AddKnowledgeBaseSources1774000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Create knowledge_base_source table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_source" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "knowledgeBaseId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "provider" character varying NOT NULL,
                "connectionId" character varying(21),
                "config" jsonb NOT NULL DEFAULT '{}',
                "syncSchedule" character varying NOT NULL DEFAULT 'manual',
                "lastSyncedAt" TIMESTAMP WITH TIME ZONE,
                "status" character varying NOT NULL DEFAULT 'ACTIVE',
                "lastError" text,
                "externalIdMap" jsonb NOT NULL DEFAULT '{}',
                CONSTRAINT "PK_knowledge_base_source" PRIMARY KEY ("id"),
                CONSTRAINT "fk_kb_source_knowledge_base_id" FOREIGN KEY ("knowledgeBaseId")
                    REFERENCES "knowledge_base" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "fk_kb_source_connection_id" FOREIGN KEY ("connectionId")
                    REFERENCES "app_connection" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_source_knowledge_base_id" ON "knowledge_base_source" ("knowledgeBaseId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_source_project_id" ON "knowledge_base_source" ("projectId")
        `)

        // Add KNOWLEDGE_BASE columns to chatbot_tool table
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "knowledgeBaseIds" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "topK" integer`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "similarityThreshold" double precision`)

        // Add sourceExternalId to knowledge_base_document for tracking synced docs
        await queryRunner.query(`ALTER TABLE "knowledge_base_document" ADD COLUMN IF NOT EXISTS "sourceId" character varying(21)`)
        await queryRunner.query(`ALTER TABLE "knowledge_base_document" ADD COLUMN IF NOT EXISTS "sourceExternalId" character varying`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "sourceExternalId"`)
        await queryRunner.query(`ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "sourceId"`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" DROP COLUMN IF EXISTS "similarityThreshold"`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" DROP COLUMN IF EXISTS "topK"`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" DROP COLUMN IF EXISTS "knowledgeBaseIds"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_kb_source_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_kb_source_knowledge_base_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "knowledge_base_source"`)
    }
}
