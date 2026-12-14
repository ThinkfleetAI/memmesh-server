import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBudgetRequest1995000000000 implements MigrationInterface {
    name = 'AddBudgetRequest1995000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "budget_request" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21) NOT NULL,
                "positionTitle" varchar NOT NULL,
                "currentBudgetCents" integer NOT NULL,
                "requestedBudgetCents" integer NOT NULL,
                "approvedBudgetCents" integer,
                "justification" text NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'pending',
                "reviewedByUserId" varchar(21),
                "reviewedAt" TIMESTAMP WITH TIME ZONE,
                "reviewComment" text,
                CONSTRAINT "pk_budget_request" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_budget_request_project" ON "budget_request" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_budget_request_status" ON "budget_request" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_budget_request_position" ON "budget_request" ("positionId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "budget_request"`)
    }
}
