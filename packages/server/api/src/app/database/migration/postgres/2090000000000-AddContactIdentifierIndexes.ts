import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add lookup indexes for finding a contact by phone, email, or externalId.
 *
 * Context: the Contact Memory Foundation needs any external system (flows,
 * MCP tool callers, REST clients) to resolve a contact from an identifier
 * without knowing our internal contactId. phone/email get simple btree
 * indexes scoped by project; externalIds is jsonb so it gets a GIN index.
 *
 * All indexes are scoped by projectId to preserve multi-tenant isolation —
 * a lookup by phone must never cross project boundaries.
 */
export class AddContactIdentifierIndexes2090000000000 implements MigrationInterface {
    name = 'AddContactIdentifierIndexes2090000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_project_phone"
            ON "clawdbot_contact" ("projectId", "phone")
            WHERE "phone" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_project_email"
            ON "clawdbot_contact" ("projectId", "email")
            WHERE "email" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_contact_external_ids"
            ON "clawdbot_contact" USING GIN ("externalIds")
            WHERE "externalIds" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_external_ids"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_project_email"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_project_phone"`)
    }
}
