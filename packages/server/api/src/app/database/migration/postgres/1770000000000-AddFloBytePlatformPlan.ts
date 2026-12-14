import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloBytePlatformPlan1770000000000 implements MigrationInterface {
    name = 'AddFloBytePlatformPlan1770000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_platform_plan" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "plan" character varying,
                "includedAiCredits" integer NOT NULL DEFAULT 0,
                "aiCreditsAutoTopUpCreditsToAdd" integer,
                "lastFreeAiCreditsRenewalDate" TIMESTAMP WITH TIME ZONE,
                "maxAutoTopUpCreditsMonthly" integer,
                "aiCreditsAutoTopUpThreshold" integer,
                "aiCreditsAutoTopUpState" character varying NOT NULL DEFAULT 'DISABLED',
                "stripeSubscriptionStartDate" integer,
                "stripeSubscriptionEndDate" integer,
                "stripeSubscriptionCancelDate" integer,
                "environmentsEnabled" boolean NOT NULL DEFAULT false,
                "analyticsEnabled" boolean NOT NULL DEFAULT false,
                "showPoweredBy" boolean NOT NULL DEFAULT true,
                "auditLogEnabled" boolean NOT NULL DEFAULT false,
                "embeddingEnabled" boolean NOT NULL DEFAULT false,
                "managePiecesEnabled" boolean NOT NULL DEFAULT false,
                "manageTemplatesEnabled" boolean NOT NULL DEFAULT false,
                "customAppearanceEnabled" boolean NOT NULL DEFAULT false,
                "teamProjectsLimit" character varying NOT NULL DEFAULT 'NONE',
                "projectRolesEnabled" boolean NOT NULL DEFAULT false,
                "customDomainsEnabled" boolean NOT NULL DEFAULT false,
                "globalConnectionsEnabled" boolean NOT NULL DEFAULT false,
                "customRolesEnabled" boolean NOT NULL DEFAULT false,
                "apiKeysEnabled" boolean NOT NULL DEFAULT false,
                "ssoEnabled" boolean NOT NULL DEFAULT false,
                "licenseKey" character varying,
                "stripeCustomerId" character varying,
                "stripeSubscriptionId" character varying,
                "stripeSubscriptionStatus" character varying,
                "projectsLimit" integer,
                "tablesEnabled" boolean NOT NULL DEFAULT true,
                "activeFlowsLimit" integer,
                "eventStreamingEnabled" boolean NOT NULL DEFAULT false,
                "dedicatedWorkers" jsonb,
                CONSTRAINT "PK_flobyte_platform_plan" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_flobyte_platform_plan_platform_id"
            ON "flobyte_platform_plan" ("platformId")
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD CONSTRAINT "fk_flobyte_platform_plan_platform_id"
            FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP CONSTRAINT IF EXISTS "fk_flobyte_platform_plan_platform_id"
        `)
        await queryRunner.query(`
            DROP INDEX IF EXISTS "idx_flobyte_platform_plan_platform_id"
        `)
        await queryRunner.query(`
            DROP TABLE IF EXISTS "flobyte_platform_plan"
        `)
    }
}
