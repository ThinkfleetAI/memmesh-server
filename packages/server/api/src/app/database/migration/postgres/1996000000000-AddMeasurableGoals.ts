import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMeasurableGoals1996000000000 implements MigrationInterface {
    name = 'AddMeasurableGoals1996000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add measurable fields to goals
        await queryRunner.query(`
            ALTER TABLE "goal"
            ADD COLUMN IF NOT EXISTS "successCriteria" text,
            ADD COLUMN IF NOT EXISTS "keyResults" jsonb,
            ADD COLUMN IF NOT EXISTS "progressPercent" integer DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "lastEvaluatedAt" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS "lastAgentNote" text
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "goal"
            DROP COLUMN IF EXISTS "successCriteria",
            DROP COLUMN IF EXISTS "keyResults",
            DROP COLUMN IF EXISTS "progressPercent",
            DROP COLUMN IF EXISTS "lastEvaluatedAt",
            DROP COLUMN IF EXISTS "lastAgentNote"
        `)
    }
}
