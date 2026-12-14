import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * One-time activation codes for self-serve license registration.
 *
 * The current license flow requires a super-admin to manually mint a
 * key via POST /admin/issue and email it to the customer. That's fine
 * for sales-led enterprise but breaks down for desktop runner self-
 * serve and for letting authenticated users register their own
 * installs.
 *
 * Flow:
 *   1. User signs in to memory.thinkfleet.ai (Cognito).
 *   2. UI calls POST /v1/license/codes → mints a row here, returns
 *      `code` (formatted XXXX-XXXX-XXXX) to display once.
 *   3. User runs `thinkfleet-memory register --code XXXX-XXXX-XXXX`
 *      on their laptop or pastes into the install wizard.
 *   4. Engine POSTs the code + deviceFingerprint to
 *      /v1/license/register → server validates the row here
 *      (unused, unexpired), creates a license_key bound to that user
 *      + fingerprint, marks usedAt + usedByFingerprint, returns the
 *      raw key once.
 *
 * Codes are SHORT-LIVED (default 10 min). The actual long-lived
 * credential is the license_key the redeem step mints; this table
 * is just the handshake. usedAt is non-null after a successful
 * redemption so we can audit / observe abuse attempts (replay of
 * a used code is rejected).
 */
export class AddLicenseActivationCode3530000000000 implements MigrationInterface {
    name = 'AddLicenseActivationCode3530000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "license_activation_code" (
                "id"                     varchar(21)  PRIMARY KEY,
                "created"                timestamp with time zone NOT NULL DEFAULT now(),
                "updated"                timestamp with time zone NOT NULL DEFAULT now(),
                "code"                   varchar(32)  NOT NULL,
                "platformId"             varchar(21)  NOT NULL,
                "userId"                 varchar(21)  NOT NULL,
                "intendedPlanTier"       varchar(32)  NOT NULL DEFAULT 'free',
                "intendedEnvironment"    varchar(32)  NOT NULL DEFAULT 'desktop',
                "intendedMemoryCap"      bigint       NOT NULL DEFAULT 500,
                "intendedFeatures"       jsonb        NOT NULL DEFAULT '[]'::jsonb,
                "intendedLabel"          text         NULL,
                "expiresAt"              timestamp with time zone NOT NULL,
                "usedAt"                 timestamp with time zone NULL,
                "usedByFingerprint"      text         NULL,
                "usedByLicenseKeyId"     varchar(21)  NULL
            )
        `)
        // Code lookup is the hot path — exact match on the user-typed
        // string. Unique to prevent code collision over the lifetime
        // of the table (random 60-bit codes make collision astronomically
        // unlikely but the index defends against it cheaply).
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_license_activation_code_unique"
              ON "license_activation_code" ("code")
        `)
        // User-scoped listing — "show me my active activation codes".
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_license_activation_code_user"
              ON "license_activation_code" ("platformId", "userId", "created" DESC)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_license_activation_code_user"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_license_activation_code_unique"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "license_activation_code"`)
    }
}
