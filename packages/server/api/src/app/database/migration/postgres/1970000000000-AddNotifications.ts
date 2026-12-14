import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddNotifications1970000000000 implements MigrationInterface {
    name = 'AddNotifications1970000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "notification" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "type" character varying(64) NOT NULL,
                "title" character varying(512) NOT NULL,
                "body" text NOT NULL,
                "linkUrl" text,
                "metadata" jsonb,
                "read" boolean NOT NULL DEFAULT false,
                "dismissed" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_notification" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_notification_user_project"
            ON "notification" ("userId", "projectId", "created" DESC)
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_notification_user_unread"
            ON "notification" ("userId", "projectId")
            WHERE "read" = false AND "dismissed" = false
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "notification_preference" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "channels" jsonb NOT NULL DEFAULT '{}',
                "muteAll" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_notification_preference" PRIMARY KEY ("id"),
                CONSTRAINT "uq_notification_preference_user" UNIQUE ("userId")
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "notification_preference"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "notification"`)
    }
}
