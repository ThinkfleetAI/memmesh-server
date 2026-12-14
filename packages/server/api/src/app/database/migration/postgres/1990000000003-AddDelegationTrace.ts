import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddDelegationTrace1990000000003 implements MigrationInterface {
    name = 'AddDelegationTrace1990000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_delegation_trace" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "parentChatbotId" character varying(21) NOT NULL,
                "childChatbotId" character varying(21) NOT NULL,
                "parentSessionId" character varying NOT NULL,
                "childSessionId" character varying NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "task" text NOT NULL,
                "result" text,
                "status" character varying NOT NULL DEFAULT 'IN_PROGRESS',
                "durationMs" integer,
                "allowedTools" jsonb,
                "delegationDepth" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_agent_delegation_trace" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_delegation_trace_parent"
            ON "agent_delegation_trace" ("parentChatbotId", "parentSessionId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_delegation_trace_child"
            ON "agent_delegation_trace" ("childChatbotId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_delegation_trace_project"
            ON "agent_delegation_trace" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_delegation_trace_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_delegation_trace_child"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_delegation_trace_parent"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_delegation_trace"`)
    }
}
