import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddConversationFTS1990000000004 implements MigrationInterface {
    name = 'AddConversationFTS1990000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add tsvector column for full-text search
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "searchVector" tsvector`)

        // Add text summary column for FTS result caching (separate from jsonb "summary")
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "searchSummary" text`)

        // Create GIN index for fast FTS
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_conversation_search" ON "chatbot_conversation" USING gin("searchVector")`)

        // Create function to build search vector from messages jsonb
        await queryRunner.query(`
            CREATE OR REPLACE FUNCTION chatbot_conversation_search_vector(messages jsonb)
            RETURNS tsvector AS $$
                SELECT to_tsvector('english',
                    COALESCE(string_agg(elem->>'content', ' '), '')
                )
                FROM jsonb_array_elements(COALESCE(messages, '[]'::jsonb)) AS elem
                WHERE elem->>'role' IN ('user', 'assistant')
                  AND elem->>'content' IS NOT NULL;
            $$ LANGUAGE sql STABLE;
        `)

        // Create trigger to auto-update searchVector on INSERT/UPDATE of messages
        await queryRunner.query(`
            CREATE OR REPLACE FUNCTION chatbot_conversation_update_search_vector()
            RETURNS trigger AS $$
            BEGIN
                NEW."searchVector" := chatbot_conversation_search_vector(NEW.messages);
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
        `)

        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_chatbot_conversation_search_vector ON chatbot_conversation`)

        await queryRunner.query(`
            CREATE TRIGGER trg_chatbot_conversation_search_vector
                BEFORE INSERT OR UPDATE OF messages ON chatbot_conversation
                FOR EACH ROW
                EXECUTE FUNCTION chatbot_conversation_update_search_vector();
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_chatbot_conversation_search_vector ON chatbot_conversation`)
        await queryRunner.query(`DROP FUNCTION IF EXISTS chatbot_conversation_update_search_vector()`)
        await queryRunner.query(`DROP FUNCTION IF EXISTS chatbot_conversation_search_vector(jsonb)`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_conversation_search"`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "searchSummary"`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" DROP COLUMN IF EXISTS "searchVector"`)
    }
}
