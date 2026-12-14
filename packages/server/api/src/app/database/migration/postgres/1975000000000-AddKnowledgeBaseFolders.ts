import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddKnowledgeBaseFolders1975000000000 implements MigrationInterface {
    name = 'AddKnowledgeBaseFolders1975000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_folder" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "knowledgeBaseId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "parentFolderId" character varying(21),
                "name" character varying NOT NULL,
                CONSTRAINT "PK_knowledge_base_folder" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_folder"
                ADD CONSTRAINT "fk_kb_folder_knowledge_base_id"
                FOREIGN KEY ("knowledgeBaseId") REFERENCES "knowledge_base" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)

        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_folder"
                ADD CONSTRAINT "fk_kb_folder_parent_folder_id"
                FOREIGN KEY ("parentFolderId") REFERENCES "knowledge_base_folder" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_folder_knowledge_base_id" ON "knowledge_base_folder" ("knowledgeBaseId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_folder_project_id" ON "knowledge_base_folder" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_folder_parent_folder_id" ON "knowledge_base_folder" ("parentFolderId")
        `)

        // Add folderId column to knowledge_base_document
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "folderId" character varying(21)
        `)

        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "knowledge_base_document"
                ADD CONSTRAINT "fk_kb_document_folder_id"
                FOREIGN KEY ("folderId") REFERENCES "knowledge_base_folder" ("id")
                ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_document_folder_id" ON "knowledge_base_document" ("folderId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP CONSTRAINT IF EXISTS "fk_kb_document_folder_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_document_folder_id"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "folderId"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_folder_parent_folder_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_folder_project_id"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_folder_knowledge_base_id"')
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base_folder"')
    }
}
