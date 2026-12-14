import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentUserProfile1990000000001 implements MigrationInterface {
    name = 'AddAgentUserProfile1990000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_user_profile" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatIdentityId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "platformId" character varying(21) NOT NULL,
                "profile" jsonb NOT NULL DEFAULT '{}',
                "profileVersion" integer NOT NULL DEFAULT 1,
                "lastUpdatedFromSessionId" character varying,
                CONSTRAINT "pk_agent_user_profile" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_user_profile_chat_identity"
            ON "agent_user_profile" ("chatIdentityId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_user_profile_project"
            ON "agent_user_profile" ("projectId")
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_user_profile_identity_project"
            ON "agent_user_profile" ("chatIdentityId", "projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_user_profile"`)
    }
}
