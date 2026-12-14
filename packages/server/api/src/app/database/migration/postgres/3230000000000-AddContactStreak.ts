import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards — Contact streaks. Adds:
 *   - `contact_streak` (per-contact ISO-week consecutive-spend tracker)
 *
 * One row per (project, contact, kind). The streak service upserts
 * via the unique index. Service reads/writes only — no migrations
 * needed at the contact level; streaks materialize as the contact
 * spends.
 */
export class AddContactStreak3230000000000 implements MigrationInterface {
    name = 'AddContactStreak3230000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "contact_streak" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "kind" character varying(32) NOT NULL DEFAULT 'weekly',
                "currentStreak" integer NOT NULL DEFAULT 0,
                "longestStreak" integer NOT NULL DEFAULT 0,
                "lastPeriodKey" character varying(16),
                "lastSpendAt" TIMESTAMP WITH TIME ZONE,
                "lastBrokenAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_contact_streak" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_contact_streak_project_contact_kind"
            ON "contact_streak" ("projectId", "contactId", "kind")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_contact_streak_project_contact_kind"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "contact_streak"`)
    }
}
