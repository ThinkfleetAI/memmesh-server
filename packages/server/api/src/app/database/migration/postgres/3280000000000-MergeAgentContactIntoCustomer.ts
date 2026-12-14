import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Unification PR 1 — fold the columns unique to `clawdbot_contact`
 * onto `customer`, then backfill every existing AgentContact row into
 * `customer`.
 *
 * Backfill matches by `(projectId, lower(email))` then by
 * `(projectId, phone)`. On match, the AgentContact-unique fields are
 * merged into the existing Customer row WITHOUT overwriting Customer's
 * pre-existing canonical fields (firstName / lastName / lifecycleStage
 * / source / tags). On miss, a new Customer row is inserted with
 * `source = 'system'` and the AgentContact data populated.
 *
 * Every backfilled row carries the original AgentContact id on the
 * temporary `mergedFromAgentContactId` column so PR 2's contact-event
 * FK migration can repoint `clawdbot_contact_event.contactId` values
 * directly, no re-matching. The mapping column is dropped in PR 3.
 *
 * `clawdbot_contact` itself is left intact — onboarding-service is
 * updated separately to stop dual-creating, but the table stays put
 * until PR 2 swaps every remaining server-side reference over.
 */
export class MergeAgentContactIntoCustomer3280000000000 implements MigrationInterface {
    name = 'MergeAgentContactIntoCustomer3280000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── 1. New columns on customer ─────────────────────────────
        await queryRunner.query(`
            ALTER TABLE "customer"
                ADD COLUMN IF NOT EXISTS "relationship" character varying(64),
                ADD COLUMN IF NOT EXISTS "isEmergency" boolean NOT NULL DEFAULT false,
                ADD COLUMN IF NOT EXISTS "priority" integer NOT NULL DEFAULT 0,
                ADD COLUMN IF NOT EXISTS "birthday" date,
                ADD COLUMN IF NOT EXISTS "customerSince" date,
                ADD COLUMN IF NOT EXISTS "segment" character varying(50),
                ADD COLUMN IF NOT EXISTS "lifetimeValue" numeric(12, 2),
                ADD COLUMN IF NOT EXISTS "chatIdentityId" character varying(21),
                ADD COLUMN IF NOT EXISTS "externalIds" jsonb,
                ADD COLUMN IF NOT EXISTS "mergedFromAgentContactId" character varying(21)
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_project_segment"
            ON "customer" ("projectId", "segment")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_chat_identity"
            ON "customer" ("chatIdentityId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_merged_from_agent_contact"
            ON "customer" ("mergedFromAgentContactId")
        `)

        // Skip backfill entirely if the source table doesn't exist (fresh
        // installs or stripped-down test databases).
        const agentContactExists = await queryRunner.query(`
            SELECT to_regclass('public.clawdbot_contact') AS reg
        `) as Array<{ reg: string | null }>
        if (!agentContactExists[0]?.reg) {
            return
        }

        // ── 2. Backfill: merge into existing Customer rows ─────────
        //
        // Match policy:
        //   - Email match (case-insensitive) within the same project — first try
        //   - Phone match within the same project — fallback
        // Both AgentContact's email/phone are nullable, so the join must
        // guard against NULL on both sides. AgentContact's `name` field
        // does NOT overwrite Customer's firstName/lastName — only its
        // AgentContact-unique fields are merged.
        //
        // COALESCE on the contact side preserves existing Customer values
        // where they exist (the merge is additive, not destructive).
        await queryRunner.query(`
            UPDATE "customer" AS c
            SET
                "relationship"             = COALESCE(c."relationship", ac."relationship"),
                "isEmergency"              = c."isEmergency" OR ac."isEmergency",
                "priority"                 = GREATEST(c."priority", ac."priority"),
                "birthday"                 = COALESCE(c."birthday", ac."birthday"),
                "customerSince"            = COALESCE(c."customerSince", ac."customerSince"),
                "segment"                  = COALESCE(c."segment", ac."segment"),
                "lifetimeValue"            = COALESCE(c."lifetimeValue", ac."lifetimeValue"),
                "chatIdentityId"           = COALESCE(c."chatIdentityId", ac."chatIdentityId"),
                "externalIds"              = COALESCE(c."externalIds", ac."externalIds"),
                "lastInteractionAt"        = GREATEST(c."lastInteractionAt", ac."lastInteractionAt"),
                "notes"                    = COALESCE(c."notes", ac."notes"),
                "mergedFromAgentContactId" = ac."id"
            FROM "clawdbot_contact" AS ac
            WHERE c."projectId" = ac."projectId"
              AND c."mergedFromAgentContactId" IS NULL
              AND (
                  (ac."email" IS NOT NULL AND c."email" IS NOT NULL AND LOWER(c."email") = LOWER(ac."email"))
                  OR
                  (ac."phone" IS NOT NULL AND c."phone" IS NOT NULL AND c."phone" = ac."phone")
              )
        `)

        // ── 3. Backfill: insert new Customer rows for orphans ──────
        //
        // Every AgentContact row not picked up by step 2 (no matching
        // Customer in the same project) becomes a new Customer with
        // source='system'. AgentContact.name → Customer.displayName;
        // firstName/lastName left null (parsing names heuristically
        // causes more problems than it solves — operators can split
        // later via the customer edit UI).
        //
        // platformId is required on Customer but optional on AgentContact;
        // resolve it by joining to the project table.
        await queryRunner.query(`
            INSERT INTO "customer" (
                "id", "created", "updated",
                "platformId", "projectId",
                "displayName", "firstName", "lastName",
                "email", "phone", "externalId",
                "tags", "lifecycleStage", "source",
                "firstSeenAt", "lastInteractionAt",
                "notes", "metadata",
                "relationship", "isEmergency", "priority",
                "birthday", "customerSince",
                "segment", "lifetimeValue", "chatIdentityId",
                "externalIds", "mergedFromAgentContactId"
            )
            SELECT
                ac."id",                                                 -- reuse AgentContact id as the new Customer id
                ac."created", ac."updated",
                p."platformId", ac."projectId",
                COALESCE(NULLIF(ac."name", ''), 'Imported contact'),     -- displayName fallback if name was blank
                NULL, NULL,                                              -- firstName / lastName — not parsed
                ac."email", ac."phone", NULL,                            -- externalId (singular) — null; externalIds carries any chatbot-side IDs
                COALESCE(ac."tags", '[]'::jsonb),
                'lead', 'system',                                        -- lifecycleStage default + source marker
                ac."created", ac."lastInteractionAt",                    -- firstSeenAt = original create timestamp
                ac."notes", ac."metadata",
                ac."relationship", ac."isEmergency", ac."priority",
                ac."birthday", ac."customerSince",
                ac."segment", ac."lifetimeValue", ac."chatIdentityId",
                ac."externalIds", ac."id"                                -- mergedFromAgentContactId
            FROM "clawdbot_contact" AS ac
            JOIN "project" AS p ON p."id" = ac."projectId"
            WHERE NOT EXISTS (
                SELECT 1 FROM "customer" AS c
                WHERE c."mergedFromAgentContactId" = ac."id"
            )
            ON CONFLICT ("id") DO NOTHING
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Reversal removes the rows that were inserted from AgentContact
        // (identifiable by mergedFromAgentContactId), drops the new
        // indices + columns, and leaves the original Customer rows
        // untouched. The merged-in field values on existing Customer
        // rows are NOT reverted — they'd need to be unmerged column-by-
        // column with knowledge of which fields the merge step changed,
        // which isn't recoverable without a snapshot. Operators rolling
        // back must accept that merged Customer rows keep the new
        // fields populated (which is generally desirable anyway).
        await queryRunner.query(`
            DELETE FROM "customer"
            WHERE "mergedFromAgentContactId" IS NOT NULL
              AND "source" = 'system'
              AND "id" = "mergedFromAgentContactId"
        `)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_merged_from_agent_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_chat_identity"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_project_segment"`)
        await queryRunner.query(`
            ALTER TABLE "customer"
                DROP COLUMN IF EXISTS "mergedFromAgentContactId",
                DROP COLUMN IF EXISTS "externalIds",
                DROP COLUMN IF EXISTS "chatIdentityId",
                DROP COLUMN IF EXISTS "lifetimeValue",
                DROP COLUMN IF EXISTS "segment",
                DROP COLUMN IF EXISTS "customerSince",
                DROP COLUMN IF EXISTS "birthday",
                DROP COLUMN IF EXISTS "priority",
                DROP COLUMN IF EXISTS "isEmergency",
                DROP COLUMN IF EXISTS "relationship"
        `)
    }
}
