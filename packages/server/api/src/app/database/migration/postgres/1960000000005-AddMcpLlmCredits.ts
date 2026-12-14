import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpLlmCredits1960000000005 implements MigrationInterface {
    name = 'AddMcpLlmCredits1960000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN "includedMcpLlmCredits" integer NOT NULL DEFAULT 50,
            ADD COLUMN "mcpLlmCreditsUsedThisMonth" integer NOT NULL DEFAULT 0,
            ADD COLUMN "lastMcpLlmResetDate" character varying
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "lastMcpLlmResetDate",
            DROP COLUMN IF EXISTS "mcpLlmCreditsUsedThisMonth",
            DROP COLUMN IF EXISTS "includedMcpLlmCredits"
        `)
    }
}
