import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * MemMesh's own OAuth authorization server.
 *
 * `oauth_client` holds third-party MCP clients (Claude, ChatGPT, Grok) — either
 * self-registered via RFC 7591 or created by a platform admin. Keeping the
 * registry here is what stops every new AI platform from needing an identity
 * provider change: the upstream IdP only ever knows MemMesh's own callback.
 *
 * `oauth_token` holds the short-lived secrets of one handshake — the pending
 * IdP round trip, the authorization code, and the access/refresh pair. Access
 * tokens are opaque and resolved by hash, exactly like a MeshKey.
 */
export class AddOAuthServer4470000000000 implements MigrationInterface {
    name = 'AddOAuthServer4470000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE "oauth_client" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "platformId" character varying(21) NOT NULL,
        "clientId" character varying NOT NULL,
        "displayName" character varying NOT NULL,
        "redirectUris" jsonb NOT NULL,
        "origin" character varying NOT NULL,
        "hashedSecret" character varying,
        "secretPrefix" character varying,
        "secretRotatedAt" TIMESTAMP WITH TIME ZONE,
        "lastUsedAt" TIMESTAMP WITH TIME ZONE,
        "revoked" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_oauth_client_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`
      CREATE INDEX "oauth_client_platform_id" ON "oauth_client" ("platformId")
    `)
        await queryRunner.query(`
      CREATE UNIQUE INDEX "oauth_client_client_id" ON "oauth_client" ("clientId")
    `)
        await queryRunner.query(`
      ALTER TABLE "oauth_client"
      ADD CONSTRAINT "FK_oauth_client_platform" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `)

        await queryRunner.query(`
      CREATE TABLE "oauth_token" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "kind" character varying NOT NULL,
        "hashedValue" character varying NOT NULL,
        "oauthClientId" character varying(21) NOT NULL,
        "platformId" character varying(21),
        "projectId" character varying(21),
        "userId" character varying(21),
        "clientState" character varying,
        "redirectUri" character varying,
        "codeChallenge" character varying,
        "codeChallengeMethod" character varying,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "consumed" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_oauth_token_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`
      CREATE UNIQUE INDEX "oauth_token_hashed_value" ON "oauth_token" ("hashedValue")
    `)
        await queryRunner.query(`
      CREATE INDEX "oauth_token_client_id" ON "oauth_token" ("oauthClientId")
    `)
        await queryRunner.query(`
      CREATE INDEX "oauth_token_expires_at" ON "oauth_token" ("expiresAt")
    `)
        // Revoking a client must take its live tokens with it — otherwise a
        // revoked client keeps working until every token happens to expire.
        await queryRunner.query(`
      ALTER TABLE "oauth_token"
      ADD CONSTRAINT "FK_oauth_token_client" FOREIGN KEY ("oauthClientId") REFERENCES "oauth_client"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oauth_token" DROP CONSTRAINT "FK_oauth_token_client"`)
        await queryRunner.query(`DROP INDEX "oauth_token_expires_at"`)
        await queryRunner.query(`DROP INDEX "oauth_token_client_id"`)
        await queryRunner.query(`DROP INDEX "oauth_token_hashed_value"`)
        await queryRunner.query(`DROP TABLE "oauth_token"`)
        await queryRunner.query(`ALTER TABLE "oauth_client" DROP CONSTRAINT "FK_oauth_client_platform"`)
        await queryRunner.query(`DROP INDEX "oauth_client_client_id"`)
        await queryRunner.query(`DROP INDEX "oauth_client_platform_id"`)
        await queryRunner.query(`DROP TABLE "oauth_client"`)
    }
}
