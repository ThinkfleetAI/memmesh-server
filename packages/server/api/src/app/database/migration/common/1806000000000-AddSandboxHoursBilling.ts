import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSandboxHoursBilling1806000000000 implements MigrationInterface {
    name = 'AddSandboxHoursBilling1806000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Track pod start/stop times for billing
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "workspace_pod"
            ADD COLUMN IF NOT EXISTS "stoppedAt" TIMESTAMP WITH TIME ZONE
        `)
        // Backfill existing running pods
        await queryRunner.query(`
            UPDATE "workspace_pod" SET "startedAt" = created WHERE status = 'running' AND "startedAt" IS NULL
        `)

        // Monthly sandbox hour counters on platform plan
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "includedSandboxHours" INTEGER NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "sandboxHoursUsedThisMonth" REAL NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "lastSandboxHoursResetDate" VARCHAR
        `)

        // Included hours per plan definition
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "includedSandboxHours" INTEGER NOT NULL DEFAULT 0
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "includedSandboxHours"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "lastSandboxHoursResetDate"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "sandboxHoursUsedThisMonth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "includedSandboxHours"`)
        await queryRunner.query(`ALTER TABLE "workspace_pod" DROP COLUMN IF EXISTS "stoppedAt"`)
        await queryRunner.query(`ALTER TABLE "workspace_pod" DROP COLUMN IF EXISTS "startedAt"`)
    }
}
