import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Native surveys + NPS — private operator-owned feedback capture,
 * distinct from public Reviews. Each `survey` row owns a public slug
 * + a list of questions (NPS / CSAT / multiple-choice / open-text /
 * boolean). Each `survey_response` row is one customer's (or an
 * anonymous visitor's) submission; `npsScore` is denormalized from the
 * answers JSONB so per-survey averages don't need to scan the blob.
 *
 * Lattice ties in via the EngagementOutcome.SURVEY_RESPONSE +
 * .NPS_RESPONSE enum values written on submission — Lattice already
 * indexes EngagementOutcome rows by contactId, so per-contact
 * satisfaction signal becomes available to the AI memory engine with
 * no additional plumbing.
 */
export class AddSurveys3420000000000 implements MigrationInterface {
    name = 'AddSurveys3420000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "survey" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(200) NOT NULL,
                "publicSlug" varchar(96) NOT NULL,
                "questions" jsonb NOT NULL,
                "style" jsonb NOT NULL,
                "allowAnonymous" boolean NOT NULL DEFAULT true,
                "enabled" boolean NOT NULL DEFAULT true,
                "responses" bigint NOT NULL DEFAULT 0,
                "averageNps" double precision,
                "createdByUserId" varchar(21)
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_survey_project"
            ON "survey" ("projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_survey_project_slug"
            ON "survey" ("projectId", "publicSlug")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "survey_response" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "surveyId" varchar(21) NOT NULL,
                "customerId" varchar(21),
                "answers" jsonb NOT NULL,
                "npsScore" double precision,
                "referrer" text
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_survey_response_survey"
            ON "survey_response" ("surveyId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_survey_response_project_customer"
            ON "survey_response" ("projectId", "customerId")
            WHERE "customerId" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_survey_response_survey_nps"
            ON "survey_response" ("surveyId", "npsScore")
            WHERE "npsScore" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_survey_response_survey_nps"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_survey_response_project_customer"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_survey_response_survey"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "survey_response"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_survey_project_slug"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_survey_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "survey"`)
    }
}
