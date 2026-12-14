import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentObservability1903000000000 implements MigrationInterface {
    name = 'AddAgentObservability1903000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_metric" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" VARCHAR(21),
                "projectId" VARCHAR(21) NOT NULL,
                "platformId" VARCHAR NOT NULL,
                "metricType" VARCHAR NOT NULL,
                "period" VARCHAR NOT NULL,
                "periodStart" VARCHAR NOT NULL,
                "value" FLOAT NOT NULL DEFAULT 0,
                "metadata" JSONB,
                CONSTRAINT "pk_agent_metric" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_agent_metric_unique"
            ON "agent_metric" ("chatbotId", "metricType", "period", "periodStart")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_agent_metric_project"
            ON "agent_metric" ("projectId", "metricType", "period")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_alert" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" VARCHAR(21) NOT NULL,
                "platformId" VARCHAR NOT NULL,
                "chatbotId" VARCHAR(21),
                "severity" VARCHAR NOT NULL,
                "status" VARCHAR NOT NULL DEFAULT 'ACTIVE',
                "title" VARCHAR NOT NULL,
                "description" TEXT NOT NULL,
                "metricType" VARCHAR,
                "threshold" FLOAT,
                "currentValue" FLOAT,
                "resolvedAt" TIMESTAMP WITH TIME ZONE,
                "acknowledgedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_agent_alert" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_agent_alert_project_status"
            ON "agent_alert" ("projectId", "status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_alert_project_status"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_alert"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_metric_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_metric_unique"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_metric"`)
    }
}
