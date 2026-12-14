import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Extension link session — device-code auth for the Chrome extension
 * (Phase 2.5). Short-lived rows (10-min TTL) that bridge an extension
 * popup's "show 6-digit code" to the operator's "confirm in browser"
 * action. Once consumed, the row is kept for audit but its
 * extensionToken column is cleared.
 */
export class AddExtensionLinkSession2780000000000 implements MigrationInterface {
    name = 'AddExtensionLinkSession2780000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "extension_link_session" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userCode" varchar(8) NOT NULL,
                "deviceLabel" varchar(100) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'pending',
                "userId" varchar(21),
                "projectId" varchar(21),
                "platformId" varchar(21),
                "extensionToken" varchar(128),
                "confirmedAt" TIMESTAMP WITH TIME ZONE,
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "ip" varchar(64),
                "userAgent" varchar(500),
                CONSTRAINT "pk_extension_link_session" PRIMARY KEY ("id")
            )
        `)
        // userCode lookup is the hot path on the operator confirm page
        // (POST /extensions/confirm). Pending rows only — once consumed
        // the row is rarely read.
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_extension_link_session_code" ON "extension_link_session" ("userCode") WHERE "status" = 'pending'`)
        // Per-IP rate limit query
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_extension_link_session_ip_recent" ON "extension_link_session" ("ip", "created")`)
        // Per-user device list (Settings → Linked extensions)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_extension_link_session_user" ON "extension_link_session" ("userId", "status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "extension_link_session"`)
    }
}
