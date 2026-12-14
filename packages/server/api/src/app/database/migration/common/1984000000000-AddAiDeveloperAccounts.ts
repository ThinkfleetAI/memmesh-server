import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAiDeveloperAccounts1984000000000 implements MigrationInterface {
    name = 'AddAiDeveloperAccounts1984000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isSqlite = queryRunner.connection.options.type === 'sqlite'
        const timestampType = isSqlite ? 'datetime' : 'TIMESTAMP WITH TIME ZONE'
        const defaultNow = isSqlite ? "datetime('now')" : 'now()'
        const numericType = isSqlite ? 'real' : 'numeric'
        const bigintType = isSqlite ? 'integer' : 'bigint'

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "ai_developer_account" (
                "id" varchar(21) NOT NULL,
                "created" ${timestampType} NOT NULL DEFAULT ${defaultNow},
                "updated" ${timestampType} NOT NULL DEFAULT ${defaultNow},
                "platformId" varchar(21) NOT NULL,
                "userId" varchar(21),
                "provider" varchar(32) NOT NULL,
                "accountType" varchar(32) NOT NULL,
                "displayName" varchar NOT NULL,
                "status" varchar(32) NOT NULL DEFAULT 'active',
                "apiKeyEncrypted" text,
                "apiKeyHint" text,
                "keyCreatedAt" ${timestampType},
                "keyExpiresAt" ${timestampType},
                "subscriptionPlan" text,
                "subscriptionCostMonthly" ${numericType},
                "renewalDate" ${timestampType},
                "lastUsedAt" ${timestampType},
                "totalTokensUsed" ${bigintType} NOT NULL DEFAULT 0,
                "totalCostUsd" ${numericType} NOT NULL DEFAULT 0,
                "teamId" text,
                "notes" text,
                CONSTRAINT "pk_ai_developer_account" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_ai_developer_account_platform_id"
            ON "ai_developer_account" ("platformId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_ai_developer_account_user_id"
            ON "ai_developer_account" ("userId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_ai_developer_account_provider"
            ON "ai_developer_account" ("provider")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_ai_developer_account_status"
            ON "ai_developer_account" ("status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "ai_developer_account"')
    }
}
