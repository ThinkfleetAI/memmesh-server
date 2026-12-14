import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Internal secrets manager (design-doc §11.5, Phase A).
 *
 * `platform_secret` holds live-brain connector credentials, encrypted at rest
 * via encryptUtils (AES-256; KMS envelope encryption is a Phase A.1 hardening).
 * The value is WRITE-ONLY — `ciphertext` is never returned by any read API;
 * only the internal connector-refresh path decrypts it. External-provider
 * secrets store `externalRef` (how to reach the customer's manager) and NO
 * ciphertext — we never hold their actual credential.
 */
export class AddPlatformSecrets3660000000000 implements MigrationInterface {
    name = 'AddPlatformSecrets3660000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "platform_secret" (
        "id"          varchar(21)  NOT NULL PRIMARY KEY,
        "created"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "platformId"  varchar(21)  NOT NULL,
        "projectId"   varchar(21),
        "name"        varchar(256) NOT NULL,
        "secretType"  varchar(32)  NOT NULL,
        "provider"    varchar(32)  NOT NULL DEFAULT 'internal',
        "ciphertext"  jsonb,
        "externalRef" jsonb
      )
    `)
        await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_platform_secret_scope"
        ON "platform_secret" ("platformId", COALESCE("projectId", ''))
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "platform_secret"`)
    }
}
