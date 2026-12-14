import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOAuthSession1990000000007 implements MigrationInterface {
    name = 'AddOAuthSession1990000000007'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "oauth_session" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "providerSlug" varchar(255) NOT NULL,
                "connectionDisplayName" varchar(255),
                "ownerId" varchar(21),
                "state" varchar(255) NOT NULL,
                "codeVerifier" varchar(255),
                "callbackUrl" text NOT NULL,
                "scopes" text[],
                "connectionConfig" jsonb DEFAULT '{}',
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "pk_oauth_session" PRIMARY KEY ("id"),
                CONSTRAINT "uq_oauth_session_state" UNIQUE ("state")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_oauth_session_state" ON "oauth_session" ("state")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_oauth_session_expires_at" ON "oauth_session" ("expiresAt")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_oauth_session_expires_at"`)
        await queryRunner.query(`DROP INDEX "idx_oauth_session_state"`)
        await queryRunner.query(`DROP TABLE "oauth_session"`)
    }
}
