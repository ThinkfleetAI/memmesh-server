import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentLeaderboard1784000000000 implements MigrationInterface {
    name = 'AddAgentLeaderboard1784000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add agents JSONB column to platform_analytics_report
        await queryRunner.query(`ALTER TABLE "platform_analytics_report" ADD COLUMN IF NOT EXISTS "agents" jsonb NOT NULL DEFAULT '[]'`)

        // Create agent_benchmark_aggregate table for cross-platform percentiles
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_benchmark_aggregate" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "totalAgents" integer NOT NULL DEFAULT 0,
                "avgConversationsPerAgent" float NOT NULL DEFAULT 0,
                "avgTaskSuccessRate" float,
                "p50Conversations" float NOT NULL DEFAULT 0,
                "p75Conversations" float NOT NULL DEFAULT 0,
                "p90Conversations" float NOT NULL DEFAULT 0,
                "p50TaskSuccessRate" float,
                "p75TaskSuccessRate" float,
                "p90TaskSuccessRate" float,
                "computedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_agent_benchmark_aggregate" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_agent_benchmark_aggregate_platform_id" ON "agent_benchmark_aggregate" ("platformId")`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "agent_benchmark_aggregate" ADD CONSTRAINT "fk_agent_benchmark_aggregate_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_benchmark_aggregate"`)
        await queryRunner.query(`ALTER TABLE "platform_analytics_report" DROP COLUMN IF EXISTS "agents"`)
    }
}
