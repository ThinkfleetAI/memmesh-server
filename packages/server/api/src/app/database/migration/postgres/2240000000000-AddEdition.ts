import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEdition2240000000000 implements MigrationInterface {
    name = 'AddEdition2240000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "edition" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "slug" character varying(64) NOT NULL,
                "parentSlug" character varying(64),
                "displayName" character varying(255) NOT NULL,
                "description" text NOT NULL,
                "domain" character varying(255) NOT NULL,
                "aliasDomains" jsonb NOT NULL DEFAULT '[]',
                "branding" jsonb NOT NULL,
                "enabledPacks" jsonb NOT NULL DEFAULT '[]',
                "defaultPersonas" jsonb NOT NULL DEFAULT '[]',
                "locationHierarchy" jsonb NOT NULL,
                "onboardingFlow" jsonb NOT NULL DEFAULT '[]',
                "pricingPlans" jsonb NOT NULL DEFAULT '[]',
                "dashboardWidgets" jsonb NOT NULL DEFAULT '[]',
                "compliance" jsonb NOT NULL DEFAULT '[]',
                "defaultVoiceConfig" jsonb,
                "defaultGreeting" text,
                "isSystem" boolean NOT NULL DEFAULT false,
                "platformId" character varying(21),
                CONSTRAINT "PK_edition" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_edition_slug_unique" ON "edition" ("slug")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_edition_domain_unique" ON "edition" ("domain")`)
        await queryRunner.query(`CREATE INDEX "idx_edition_parent_slug" ON "edition" ("parentSlug")`)
        await queryRunner.query(`CREATE INDEX "idx_edition_platform_id" ON "edition" ("platformId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_edition_platform_id"`)
        await queryRunner.query(`DROP INDEX "idx_edition_parent_slug"`)
        await queryRunner.query(`DROP INDEX "idx_edition_domain_unique"`)
        await queryRunner.query(`DROP INDEX "idx_edition_slug_unique"`)
        await queryRunner.query(`DROP TABLE "edition"`)
    }
}
