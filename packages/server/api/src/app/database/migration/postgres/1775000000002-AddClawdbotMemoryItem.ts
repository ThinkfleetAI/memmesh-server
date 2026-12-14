import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotMemoryItem1775000000002 implements MigrationInterface {
    name = 'AddClawdbotMemoryItem1775000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Ensure pgvector extension exists (already created by knowledge base migration)
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_memory_item" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21),
                "type" varchar NOT NULL,
                "content" text NOT NULL,
                "category" varchar,
                "importance" integer NOT NULL DEFAULT 5,
                "source" varchar,
                "sessionKey" varchar,
                "chatIdentityId" varchar(21),
                "metadata" jsonb,
                "embedding" vector(1536),
                CONSTRAINT "fk_memory_item_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_memory_item_project_id" ON "clawdbot_memory_item" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_memory_item_project_type" ON "clawdbot_memory_item" ("projectId", "type")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_memory_item_project_chatbot" ON "clawdbot_memory_item" ("projectId", "chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_memory_item_chat_identity" ON "clawdbot_memory_item" ("projectId", "chatIdentityId")`)

        // HNSW index for fast approximate nearest neighbor search
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_embedding_hnsw"
            ON "clawdbot_memory_item"
            USING hnsw ("embedding" vector_cosine_ops)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_embedding_hnsw"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_chat_identity"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_project_chatbot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_project_type"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_memory_item"`)
    }
}
