import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * bge-large-en-v1.5 produces 1024-dim vectors. The embedding column was
 * provisioned at vector(1536) (OpenAI-style) and has never been populated, so
 * this drops + recreates it at 1024 and rebuilds the HNSW cosine index. Safe:
 * no embeddings exist yet (the dedicated embed-server is only just being wired
 * in), so there's no data to lose.
 */
export class AlterMemoryEmbeddingDim10243540000000000 implements MigrationInterface {
    name = 'AlterMemoryEmbeddingDim10243540000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_embedding_hnsw"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "embedding"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" ADD COLUMN "embedding" vector(1024)`)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_embedding_hnsw"
            ON "clawdbot_memory_item"
            USING hnsw ("embedding" vector_cosine_ops)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_embedding_hnsw"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "embedding"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" ADD COLUMN "embedding" vector(1536)`)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_embedding_hnsw"
            ON "clawdbot_memory_item"
            USING hnsw ("embedding" vector_cosine_ops)
        `)
    }
}
