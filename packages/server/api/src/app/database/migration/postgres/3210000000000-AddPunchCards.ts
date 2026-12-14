import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards — PunchCards. Adds:
 *   - `punch_card` (config — one per "buy N, get 1 free" loyalty card)
 *   - `punch_card_progress` (per-contact state — current count + claim history)
 *
 * Indices:
 *   - punch_card: (projectId, enabled) — list active cards.
 *   - punch_card_progress: unique (projectId, punchCardId, contactId)
 *     because progress is one row per (card, contact). Lookup hits a
 *     unique index. Also (projectId, contactId) so "all my cards"
 *     for a contact is a single index scan.
 */
export class AddPunchCards3210000000000 implements MigrationInterface {
    name = 'AddPunchCards3210000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "punch_card" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "name" character varying(120) NOT NULL,
                "description" character varying(1000),
                "enabled" boolean NOT NULL DEFAULT true,
                "totalPunches" integer NOT NULL,
                "rewardLabel" character varying(120) NOT NULL,
                "minSpendPerPunch" numeric(14, 4),
                "spendSourceFilter" jsonb,
                "resetOnClaim" boolean NOT NULL DEFAULT true,
                "imageUrl" character varying(500),
                CONSTRAINT "PK_punch_card" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_punch_card_project_enabled"
            ON "punch_card" ("projectId", "enabled")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "punch_card_progress" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "punchCardId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "punchCount" integer NOT NULL DEFAULT 0,
                "lifetimeClaims" integer NOT NULL DEFAULT 0,
                "lastPunchAt" TIMESTAMP WITH TIME ZONE,
                "lastClaimedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_punch_card_progress" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_punch_card_progress_card_contact"
            ON "punch_card_progress" ("projectId", "punchCardId", "contactId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_punch_card_progress_project_contact"
            ON "punch_card_progress" ("projectId", "contactId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_punch_card_progress_project_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_punch_card_progress_card_contact"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "punch_card_progress"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_punch_card_project_enabled"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "punch_card"`)
    }
}
