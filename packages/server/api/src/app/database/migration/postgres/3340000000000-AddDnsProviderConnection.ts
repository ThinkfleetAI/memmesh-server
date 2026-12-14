import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `dns_provider_connection` — per-project DNS-provider auth
 * record for the auto-apply flow. One row per (project, provider);
 * re-connecting upserts in place. Credentials live in a JSONB
 * `credentials` column as an encrypted blob (EncryptedObject from
 * helper/encryption), provider-specific shape documented on the
 * entity file.
 */
export class AddDnsProviderConnection3340000000000 implements MigrationInterface {
    name = 'AddDnsProviderConnection3340000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "dns_provider_connection" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "provider" character varying(32) NOT NULL,
                "status" character varying(16) NOT NULL DEFAULT 'connected',
                "accountIdentifier" character varying(256),
                "credentials" jsonb NOT NULL DEFAULT '{}',
                "lastUsedAt" timestamp with time zone,
                "lastError" text,
                CONSTRAINT "PK_dns_provider_connection" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_dns_provider_connection_unique"
            ON "dns_provider_connection" ("projectId", "provider")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_dns_provider_connection_platform"
            ON "dns_provider_connection" ("platformId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_dns_provider_connection_platform"`)
        await queryRunner.query(`DROP INDEX "idx_dns_provider_connection_unique"`)
        await queryRunner.query(`DROP TABLE "dns_provider_connection"`)
    }
}
