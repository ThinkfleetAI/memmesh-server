import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWaitlistSignup1981000000000 implements MigrationInterface {
    name = 'AddWaitlistSignup1981000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isSqlite = queryRunner.connection.options.type === 'sqlite'
        const timestampType = isSqlite ? 'datetime' : 'TIMESTAMP WITH TIME ZONE'
        const defaultNow = isSqlite ? "datetime('now')" : 'now()'

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "waitlist_signup" (
                "id" varchar(21) NOT NULL,
                "created" ${timestampType} NOT NULL DEFAULT ${defaultNow},
                "updated" ${timestampType} NOT NULL DEFAULT ${defaultNow},
                "email" varchar NOT NULL,
                "status" varchar(32) NOT NULL DEFAULT 'pending',
                "source" varchar(64) NOT NULL DEFAULT 'website',
                "invitedAt" ${timestampType},
                "platformId" varchar(21) NOT NULL,
                CONSTRAINT "pk_waitlist_signup" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_waitlist_signup_email_platform"
            ON "waitlist_signup" ("email", "platformId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_waitlist_signup_status"
            ON "waitlist_signup" ("status")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_waitlist_signup_platform_id"
            ON "waitlist_signup" ("platformId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "waitlist_signup"')
    }
}
