import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Brain-scoped knowledge bases, with the governance columns that make document
 * ingestion sellable to an enterprise.
 *
 * WHY THIS SHAPE
 *
 * The knowledge base tables have existed since 1773000000000 but were never
 * wired to anything — no module, no routes, nothing reads a chunk. This
 * migration is the first half of finishing them (docs/enterprise-document-
 * ingestion.md), and it adds the three things that are cheap now and a
 * migration nightmare after a tenant's corpus has landed.
 *
 * 1. brainId
 *
 * `knowledge_base` was project-scoped, the same trap the brain KG pages fell
 * into. A brain is the primary object customers buy, sell and reason about, so
 * its documents belong to it. Nullable, because existing project-level
 * knowledge bases predate brains and must keep working.
 *
 * 2. The document is the ACL anchor
 *
 * An extracted fact is a new sentence that no longer resembles the document it
 * came from — "severance for VPs is 12 months" carries no trace of the
 * restricted folder it was read out of. Putting the permission set on the
 * document instead of on every derived artifact collapses ACL propagation, the
 * multi-source merge rule, and the consolidation leak vector into one column in
 * one place, and makes revocation a single row update.
 *
 * `accessPolicy` is jsonb rather than a join table because the common case is a
 * whole corpus sharing one policy, the shape differs per source provider, and
 * we do not yet have the directory sync that would make group ids joinable.
 *
 * FAIL CLOSED: the retrieval predicate treats a NULL or malformed policy as
 * restricted-with-no-principals. A sync failure must never open a door, so the
 * column is deliberately left nullable and interpreted strictly, rather than
 * defaulted to something permissive that reads as "fine".
 *
 * 3. sensitivity vs sensitiveFlags
 *
 * Two columns, because they are two different claims. `sensitivity` is a policy
 * decision a human owns and can raise. `sensitiveFlags` is evidence a detector
 * produced. Collapsing them would let a classifier silently downgrade a
 * document an admin had classified, which is precisely the failure an auditor
 * asks about.
 *
 * `authority` exists for the conflict rule: when a document fact and a
 * conversation fact disagree, a published policy outranks a passing remark in
 * chat. Higher wins.
 *
 * `deletedAt` is a soft delete because deletion propagation from a source
 * system must cascade visibility to derived artifacts, and a hard delete
 * destroys the audit trail that proves the cascade happened.
 *
 * 4. knowledge_base_access_event
 *
 * "Let a company see how things are used" is the product, not a log file. The
 * withheld columns are the important half: an access log that only records
 * successes cannot prove a negative, and proving the negative — "this
 * contractor's assistant never saw the M&A folder" — is the enterprise sale.
 */
export class AddGovernedKnowledgeBase4440000000000 implements MigrationInterface {
    name = 'AddGovernedKnowledgeBase4440000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "knowledge_base"
            ADD COLUMN IF NOT EXISTS "brainId" character varying(21)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_knowledge_base_brain_id"
            ON "knowledge_base" ("brainId")
            WHERE "brainId" IS NOT NULL
        `)

        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "sensitivity" character varying(24) NOT NULL DEFAULT 'INTERNAL'
        `)
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "sensitiveFlags" jsonb
        `)
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "accessPolicy" jsonb
        `)
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "authority" integer NOT NULL DEFAULT 50
        `)
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN IF NOT EXISTS "aclSyncedAt" TIMESTAMP WITH TIME ZONE
        `)

        // The retrieval predicate filters on (knowledgeBaseId, deletedAt IS
        // NULL) before it ever touches the vector ordering, so this index is on
        // the hot path of every governed search.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_document_live"
            ON "knowledge_base_document" ("knowledgeBaseId")
            WHERE "deletedAt" IS NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_document_sensitivity"
            ON "knowledge_base_document" ("knowledgeBaseId", "sensitivity")
            WHERE "deletedAt" IS NULL
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_access_event" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "brainId" character varying(21),
                "knowledgeBaseId" character varying(21) NOT NULL,
                "principalId" character varying(64),
                "principalType" character varying(24) NOT NULL DEFAULT 'USER',
                "action" character varying(24) NOT NULL,
                "query" text,
                "grantedDocumentIds" jsonb,
                "grantedChunkIds" jsonb,
                "withheldDocumentIds" jsonb,
                "withheldReason" character varying(64),
                "resultCount" integer NOT NULL DEFAULT 0,
                "latencyMs" integer,
                CONSTRAINT "PK_knowledge_base_access_event" PRIMARY KEY ("id")
            )
        `)

        // "show me every answer that used this document" is a containment query
        // over grantedDocumentIds; without a GIN index it degrades to a scan of
        // the whole audit history.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_access_granted_docs"
            ON "knowledge_base_access_event" USING GIN ("grantedDocumentIds")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_access_kb_created"
            ON "knowledge_base_access_event" ("knowledgeBaseId", "created")
        `)
        // "prove this principal never saw X" — scoped by who, ordered by when.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_kb_access_principal_created"
            ON "knowledge_base_access_event" ("principalId", "created")
            WHERE "principalId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_access_principal_created"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_access_kb_created"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_access_granted_docs"')
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base_access_event"')

        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_document_sensitivity"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_kb_document_live"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "aclSyncedAt"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "deletedAt"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "authority"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "accessPolicy"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "sensitiveFlags"')
        await queryRunner.query('ALTER TABLE "knowledge_base_document" DROP COLUMN IF EXISTS "sensitivity"')

        await queryRunner.query('DROP INDEX IF EXISTS "idx_knowledge_base_brain_id"')
        await queryRunner.query('ALTER TABLE "knowledge_base" DROP COLUMN IF EXISTS "brainId"')
    }
}
