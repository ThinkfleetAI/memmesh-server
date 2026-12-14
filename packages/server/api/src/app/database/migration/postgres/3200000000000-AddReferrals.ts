import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards — Referrals. Adds:
 *   - `referral_code` (one per contact — stable, human-readable)
 *   - `referral_event` (referral lifecycle ledger)
 *
 * Plus RewardsConfig columns for referrer/referee award amounts and
 * the optional per-code monthly cap (anti-fraud guardrail).
 *
 * Indices:
 *   - referral_code: unique (projectId, code) so the lookup hits a
 *     unique index. Plus (projectId, contactId) so "get my code"
 *     for an existing contact is single-row.
 *   - referral_event: (projectId, refereeContactId) for the "has
 *     this contact already been referred?" anti-fraud check.
 *     (projectId, referrerContactId, status) for "list referrals
 *     for super-fan X" + status filter.
 */
export class AddReferrals3200000000000 implements MigrationInterface {
    name = 'AddReferrals3200000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // RewardsConfig referral columns (additive — existing rows
        // get the defaults so referrals stay disabled until the
        // operator sets non-zero awards).
        await queryRunner.query(`
            ALTER TABLE "rewards_config"
            ADD COLUMN IF NOT EXISTS "referrerPointsAward" integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "refereePointsAward" integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "maxReferralsPerCodePerMonth" integer
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "referral_code" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "code" character varying(32) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "totalReferrals" integer NOT NULL DEFAULT 0,
                "qualifiedReferrals" integer NOT NULL DEFAULT 0,
                CONSTRAINT "PK_referral_code" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_referral_code_project_code"
            ON "referral_code" ("projectId", "code")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_referral_code_project_contact"
            ON "referral_code" ("projectId", "contactId")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "referral_event" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "referralCodeId" character varying(21) NOT NULL,
                "referrerContactId" character varying(21) NOT NULL,
                "refereeContactId" character varying(21) NOT NULL,
                "status" character varying(32) NOT NULL DEFAULT 'pending',
                "referrerPointsAwarded" integer NOT NULL DEFAULT 0,
                "refereePointsAwarded" integer NOT NULL DEFAULT 0,
                "qualifiedAt" TIMESTAMP WITH TIME ZONE,
                "rewardedAt" TIMESTAMP WITH TIME ZONE,
                "note" character varying(280),
                "metadata" jsonb,
                CONSTRAINT "PK_referral_event" PRIMARY KEY ("id")
            )
        `)
        // Anti-double-attribution: a contact can only be referred once
        // (unique on projectId + refereeContactId). Without this, an
        // operator running a refer-then-revoke flow could double-mint.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_referral_event_project_referee"
            ON "referral_event" ("projectId", "refereeContactId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_referral_event_project_referrer_status"
            ON "referral_event" ("projectId", "referrerContactId", "status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_referral_event_project_referrer_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_referral_event_project_referee"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "referral_event"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_referral_code_project_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_referral_code_project_code"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "referral_code"`)
        await queryRunner.query(`
            ALTER TABLE "rewards_config"
            DROP COLUMN IF EXISTS "maxReferralsPerCodePerMonth",
            DROP COLUMN IF EXISTS "refereePointsAward",
            DROP COLUMN IF EXISTS "referrerPointsAward"
        `)
    }
}
