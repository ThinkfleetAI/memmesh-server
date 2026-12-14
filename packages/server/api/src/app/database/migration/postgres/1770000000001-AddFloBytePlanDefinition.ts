import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloBytePlanDefinition1770000000001 implements MigrationInterface {
    name = 'AddFloBytePlanDefinition1770000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_plan_definition" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "name" character varying NOT NULL,
                "description" character varying,
                "stripeMonthlyPriceId" character varying,
                "stripeYearlyPriceId" character varying,
                "isActive" boolean NOT NULL DEFAULT true,
                "sortOrder" integer NOT NULL DEFAULT 0,
                "activeFlowsLimit" integer,
                "projectsLimit" integer,
                "includedAiCredits" integer NOT NULL DEFAULT 0,
                "teamProjectsLimit" character varying NOT NULL DEFAULT 'NONE',
                "showPoweredBy" boolean NOT NULL DEFAULT true,
                "analyticsEnabled" boolean NOT NULL DEFAULT false,
                "auditLogEnabled" boolean NOT NULL DEFAULT false,
                "embeddingEnabled" boolean NOT NULL DEFAULT false,
                "globalConnectionsEnabled" boolean NOT NULL DEFAULT false,
                "managePiecesEnabled" boolean NOT NULL DEFAULT false,
                "manageTemplatesEnabled" boolean NOT NULL DEFAULT false,
                "customAppearanceEnabled" boolean NOT NULL DEFAULT false,
                "customDomainsEnabled" boolean NOT NULL DEFAULT false,
                "projectRolesEnabled" boolean NOT NULL DEFAULT false,
                "apiKeysEnabled" boolean NOT NULL DEFAULT false,
                "ssoEnabled" boolean NOT NULL DEFAULT false,
                "customRolesEnabled" boolean NOT NULL DEFAULT false,
                "eventStreamingEnabled" boolean NOT NULL DEFAULT false,
                "environmentsEnabled" boolean NOT NULL DEFAULT false,
                "tablesEnabled" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_flobyte_plan_definition" PRIMARY KEY ("id")
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DROP TABLE IF EXISTS "flobyte_plan_definition"
        `)
    }
}
