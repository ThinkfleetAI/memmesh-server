import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Lead-gen primitive — operator runs a search (industry + location) and
 * gets back local business listings. Each search is persisted for audit
 * + so operators can re-open and add more leads to their CRM later.
 *
 * lead_search: one row per query (criteria + provider used + counts).
 * lead: one row per result returned. customerId is set when the
 *       operator converts the lead into a CRM customer.
 *
 * Provider abstraction:
 * - 'stub' returns deterministic mock data so the feature works
 *   immediately on a fresh install with no API keys configured.
 * - 'google_places' uses Google Places Nearby Search (requires
 *   AP_GOOGLE_PLACES_API_KEY env var).
 * - Future: 'thinkfleet_browser' for social-mining + contact-page
 *   scraping via the qa-browser.thinkfleet.ai SaaS.
 */
export class AddLeadSearch2640000000000 implements MigrationInterface {
    name = 'AddLeadSearch2640000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "lead_search" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "criteria" jsonb NOT NULL,
                "provider" varchar(40) NOT NULL,
                "status" varchar(20) NOT NULL DEFAULT 'completed',
                "leadCount" integer NOT NULL DEFAULT 0,
                "convertedCount" integer NOT NULL DEFAULT 0,
                "errorMessage" text,
                CONSTRAINT "pk_lead_search" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_lead_search_project_created" ON "lead_search" ("projectId", "created")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "lead" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "leadSearchId" varchar(21) NOT NULL,
                "name" varchar(512) NOT NULL,
                "phone" varchar(64),
                "email" varchar(320),
                "website" text,
                "address" text,
                "businessName" varchar(512),
                "rating" real,
                "source" varchar(64) NOT NULL,
                "sourceUrl" text,
                "confidence" integer NOT NULL DEFAULT 50,
                "metadata" jsonb,
                "customerId" varchar(21),
                "convertedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_lead" PRIMARY KEY ("id"),
                CONSTRAINT "fk_lead_lead_search" FOREIGN KEY ("leadSearchId") REFERENCES "lead_search"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_lead_project_search" ON "lead" ("projectId", "leadSearchId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_lead_project_customer" ON "lead" ("projectId", "customerId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "lead"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "lead_search"`)
    }
}
