import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Lead scrape schedules — Phase 3 of lead-gen.
 *
 * Operator picks a query/location/cadence + which sources to consult
 * (yelp_api, opencorporates, google_places_details, contact_page).
 * A worker fires at the configured cadence and posts the resulting
 * leads as a LeadSearch row with provider=BROWSER_WORKER.
 *
 * Cadence stored as a string label (daily / weekly / monthly) — the
 * scheduler service translates that into a concrete next-run timestamp
 * stored in `nextRunAt`. A composite index on (enabled, nextRunAt)
 * makes the cron picker query trivially fast even with thousands of
 * schedules.
 */
export class AddLeadScrapeSchedule2750000000000 implements MigrationInterface {
    name = 'AddLeadScrapeSchedule2750000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "lead_scrape_schedule" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(200) NOT NULL,
                "criteria" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "cadence" varchar(16) NOT NULL,
                "maxLeadsPerRun" integer NOT NULL DEFAULT 50,
                "enabled" boolean NOT NULL DEFAULT true,
                "lastRunAt" TIMESTAMP WITH TIME ZONE,
                "lastRunStatus" varchar(32),
                "lastRunError" text,
                "nextRunAt" TIMESTAMP WITH TIME ZONE,
                "sources" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_lead_scrape_schedule" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_lead_scrape_project" ON "lead_scrape_schedule" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_lead_scrape_next_run" ON "lead_scrape_schedule" ("enabled", "nextRunAt")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "lead_scrape_schedule"`)
    }
}
