import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEditionSqlite2240000000000 implements MigrationInterface {
    name = 'AddEditionSqlite2240000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "edition" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "slug" varchar(64) NOT NULL,
                "parentSlug" varchar(64),
                "displayName" varchar(255) NOT NULL,
                "description" text NOT NULL,
                "domain" varchar(255) NOT NULL,
                "aliasDomains" text NOT NULL DEFAULT '[]',
                "branding" text NOT NULL,
                "enabledPacks" text NOT NULL DEFAULT '[]',
                "defaultPersonas" text NOT NULL DEFAULT '[]',
                "locationHierarchy" text NOT NULL,
                "onboardingFlow" text NOT NULL DEFAULT '[]',
                "pricingPlans" text NOT NULL DEFAULT '[]',
                "dashboardWidgets" text NOT NULL DEFAULT '[]',
                "compliance" text NOT NULL DEFAULT '[]',
                "defaultVoiceConfig" text,
                "defaultGreeting" text,
                "isSystem" boolean NOT NULL DEFAULT 0,
                "platformId" varchar(21),
                PRIMARY KEY ("id")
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
