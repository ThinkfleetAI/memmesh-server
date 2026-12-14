import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProviderRegistry1990000000005 implements MigrationInterface {
    name = 'AddProviderRegistry1990000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "provider" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "slug" varchar(255) NOT NULL,
                "displayName" varchar(255) NOT NULL,
                "authMode" varchar(50) NOT NULL,
                "authorizationUrl" text,
                "tokenUrl" text,
                "refreshUrl" text,
                "defaultScopes" text[],
                "scopeSeparator" varchar(10) DEFAULT ' ',
                "authorizationParams" jsonb DEFAULT '{}',
                "tokenParams" jsonb DEFAULT '{}',
                "proxyBaseUrl" text,
                "proxyConfig" jsonb DEFAULT '{}',
                "connectionConfigFields" jsonb DEFAULT '{}',
                "categories" text[] DEFAULT '{}',
                "disablePkce" boolean DEFAULT false,
                "authorizationMethod" varchar(20) DEFAULT 'body',
                "bodyFormat" varchar(10) DEFAULT 'form',
                "tokenResponseMetadata" text[] DEFAULT '{}',
                "alternateAccessTokenResponsePath" varchar(255),
                "docs" text,
                "logoUrl" text,
                CONSTRAINT "pk_provider" PRIMARY KEY ("id"),
                CONSTRAINT "uq_provider_slug" UNIQUE ("slug")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_provider_slug" ON "provider" ("slug")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_provider_auth_mode" ON "provider" ("authMode")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_provider_auth_mode"`)
        await queryRunner.query(`DROP INDEX "idx_provider_slug"`)
        await queryRunner.query(`DROP TABLE "provider"`)
    }
}
