import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Backfill chatIdentityId on existing contacts so user-scoped memories
 * can attach to them going forward.
 *
 * For every clawdbot_contact with chatIdentityId = NULL, we create a
 * new clawdbot_chat_identity (projectId + displayName = contact.name,
 * metadata: { source: 'contact_backfill', phone, email }) and link it.
 *
 * Implemented as a PL/pgSQL loop so each contact gets its own freshly
 * generated identity id — a set-based CTE can't guarantee 1:1 mapping
 * when contact names are not unique within a project.
 *
 * Uses MD5 of random()+contact_id truncated to 21 chars (matching the
 * shape of the app's nanoid-based apIds). Non-crypto but unique enough
 * for a one-shot backfill.
 */
export class BackfillContactChatIdentity2090000000001 implements MigrationInterface {
    name = 'BackfillContactChatIdentity2090000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DO $$
            DECLARE
                c RECORD;
                new_identity_id TEXT;
            BEGIN
                FOR c IN
                    SELECT id, "projectId", name, phone, email
                    FROM "clawdbot_contact"
                    WHERE "chatIdentityId" IS NULL
                LOOP
                    new_identity_id := SUBSTRING(MD5(RANDOM()::text || c.id), 1, 21);

                    INSERT INTO "clawdbot_chat_identity"
                        ("id", "created", "updated", "projectId", "displayName", "userId", "metadata")
                    VALUES (
                        new_identity_id,
                        NOW(),
                        NOW(),
                        c."projectId",
                        c.name,
                        NULL,
                        jsonb_build_object(
                            'source', 'contact_backfill',
                            'phone', c.phone,
                            'email', c.email
                        )
                    );

                    UPDATE "clawdbot_contact"
                    SET "chatIdentityId" = new_identity_id
                    WHERE id = c.id;
                END LOOP;
            END $$;
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Reversible: null out chatIdentityId on contacts that were
        // backfilled (identifiable by metadata.source), then delete those
        // identities. Matches on the metadata tag so we don't touch
        // identities created via the UI or signed-in users.
        await queryRunner.query(`
            UPDATE "clawdbot_contact" c
            SET "chatIdentityId" = NULL
            FROM "clawdbot_chat_identity" i
            WHERE c."chatIdentityId" = i.id
              AND i.metadata->>'source' = 'contact_backfill'
        `)
        await queryRunner.query(`
            DELETE FROM "clawdbot_chat_identity"
            WHERE metadata->>'source' = 'contact_backfill'
        `)
    }
}
