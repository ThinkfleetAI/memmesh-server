import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds the `agent_memory_block` table — labeled, sized, in-context
 * scratchpads that agents read from their system prompt and write via
 * MCP tools. Distinct from `clawdbot_memory_item` (extracted facts):
 * blocks are *curated* state, items are *derived* knowledge.
 *
 * Owner coordinates (projectId/locationId/chatbotId/chatIdentityId/
 * sessionKey) are nullable; `scope` is the source of truth for which
 * coordinate combination applies. The unique index uses COALESCE so
 * NULLs collapse to '' — without that, plain UNIQUE treats NULLs as
 * distinct and you get duplicate (scope, label) rows for the same
 * scope owner.
 */
export class AddAgentMemoryBlock3090000000000 implements MigrationInterface {
    name = 'AddAgentMemoryBlock3090000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_memory_block" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "locationId" varchar(21),
                "chatbotId" varchar(21),
                "chatIdentityId" varchar(21),
                "sessionKey" varchar,
                "scope" varchar NOT NULL,
                "label" varchar(128) NOT NULL,
                "value" text NOT NULL,
                "sizeLimitTokens" integer NOT NULL DEFAULT 1000,
                "importance" real NOT NULL DEFAULT 0.5,
                "lastEditedBy" varchar,
                "lastEditedAt" TIMESTAMP WITH TIME ZONE,
                "version" integer NOT NULL DEFAULT 1
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_block_platform_scope"
            ON "agent_memory_block" ("platformId", "scope")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_block_project"
            ON "agent_memory_block" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_block_location"
            ON "agent_memory_block" ("locationId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_block_chatbot"
            ON "agent_memory_block" ("chatbotId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_block_chat_identity"
            ON "agent_memory_block" ("chatIdentityId")
        `)

        // Uniqueness: one block per (scope, scope-owner-coords, label).
        // COALESCE collapses NULLs to '' so plain UNIQUE semantics work.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_memory_block_scope_owner_label"
            ON "agent_memory_block" (
                "platformId",
                "scope",
                COALESCE("projectId", ''),
                COALESCE("locationId", ''),
                COALESCE("chatbotId", ''),
                COALESCE("chatIdentityId", ''),
                COALESCE("sessionKey", ''),
                "label"
            )
        `)

        // FKs match the cascade semantics established by 2400000000000:
        // deleting a chatbot or location wipes its blocks too.
        await queryRunner.query(`
            ALTER TABLE "agent_memory_block"
            ADD CONSTRAINT "fk_memory_block_chatbot"
            FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
        `)
        await queryRunner.query(`
            ALTER TABLE "agent_memory_block"
            ADD CONSTRAINT "fk_memory_block_location"
            FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "agent_memory_block" DROP CONSTRAINT IF EXISTS "fk_memory_block_location"`)
        await queryRunner.query(`ALTER TABLE "agent_memory_block" DROP CONSTRAINT IF EXISTS "fk_memory_block_chatbot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_memory_block_scope_owner_label"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_block_chat_identity"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_block_chatbot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_block_location"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_block_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_block_platform_scope"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_memory_block"`)
    }
}
