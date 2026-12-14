import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotChatIdentity1775000000003 implements MigrationInterface {
    name = 'AddClawdbotChatIdentity1775000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Chat identity table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_chat_identity" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "displayName" varchar,
                "userId" varchar,
                "metadata" jsonb
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chat_identity_project_id" ON "clawdbot_chat_identity" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chat_identity_user_id" ON "clawdbot_chat_identity" ("userId")`)

        // Chat identity link table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_chat_identity_link" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatIdentityId" varchar(21) NOT NULL,
                "channelType" varchar NOT NULL,
                "platformUserId" varchar NOT NULL,
                "displayName" varchar,
                CONSTRAINT "fk_identity_link_identity_id" FOREIGN KEY ("chatIdentityId") REFERENCES "clawdbot_chat_identity"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_identity_link_identity_id" ON "clawdbot_chat_identity_link" ("chatIdentityId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_identity_link_channel_user" ON "clawdbot_chat_identity_link" ("channelType", "platformUserId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_identity_link_channel_user"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_identity_link_identity_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_chat_identity_link"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chat_identity_user_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chat_identity_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_chat_identity"`)
    }
}
