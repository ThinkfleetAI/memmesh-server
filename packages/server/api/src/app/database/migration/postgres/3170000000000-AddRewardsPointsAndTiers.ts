import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 2 of Rewards. Adds:
 *   - `rewards_config` (per-project — points conversion + tier method)
 *   - `rewards_tier` (per-project, fully operator-configurable)
 *   - `points_transaction` (append-only ledger)
 *   - `points_balance` (materialized current balance per contact)
 *
 * Indexes scoped tight: balance lookups are (projectId, contactId) UNIQUE
 * because we materialize one row per contact; ledger lookups are
 * (projectId, contactId) for chronological history scans + a (externalOrderId)
 * unique-ish index that gates spend-intake idempotency.
 *
 * No DROP CASCADE on down() — we keep referential integrity at the app
 * layer (the points service refuses to write balances when no transaction
 * exists, and refuses to write transactions for unknown projects).
 */
export class AddRewardsPointsAndTiers3170000000000 implements MigrationInterface {
    name = 'AddRewardsPointsAndTiers3170000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "rewards_config" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT false,
                "pointsPerCurrencyUnit" numeric(10, 4) NOT NULL DEFAULT 1.0,
                "currency" character varying(3) NOT NULL DEFAULT 'USD',
                "tierMethod" character varying(32) NOT NULL DEFAULT 'current_balance',
                "pointsPerReview" integer,
                "webhookSecret" character varying(128),
                CONSTRAINT "PK_rewards_config" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_rewards_config_project"
            ON "rewards_config" ("projectId")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "rewards_tier" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "name" character varying(64) NOT NULL,
                "threshold" integer NOT NULL,
                "pointsMultiplier" numeric(6, 2) NOT NULL DEFAULT 1.0,
                "perks" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "color" character varying(32),
                "promotionBonus" integer,
                "enabled" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_rewards_tier" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_rewards_tier_project_threshold"
            ON "rewards_tier" ("projectId", "threshold")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "points_transaction" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "amount" integer NOT NULL,
                "source" character varying(32) NOT NULL,
                "sourceRefId" character varying(128),
                "description" character varying(280),
                "spendAmount" numeric(14, 4),
                "spendCurrency" character varying(3),
                "metadata" jsonb,
                CONSTRAINT "PK_points_transaction" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_points_transaction_project_contact"
            ON "points_transaction" ("projectId", "contactId", "created" DESC)
        `)
        // Idempotency: a partial unique index on (projectId, sourceRefId)
        // for SPEND-source rows ensures the same external order can't be
        // processed twice. Other sources don't need uniqueness so we
        // partial-filter to spend.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_points_transaction_spend_idem"
            ON "points_transaction" ("projectId", "sourceRefId")
            WHERE "source" = 'spend' AND "sourceRefId" IS NOT NULL
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "points_balance" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "currentBalance" integer NOT NULL DEFAULT 0,
                "lifetimeEarned" integer NOT NULL DEFAULT 0,
                "lifetimeRedeemed" integer NOT NULL DEFAULT 0,
                "currentTierId" character varying(21),
                "tierSince" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_points_balance" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_points_balance_project_contact"
            ON "points_balance" ("projectId", "contactId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_points_balance_project_contact"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "points_balance"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_points_transaction_spend_idem"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_points_transaction_project_contact"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "points_transaction"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_rewards_tier_project_threshold"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "rewards_tier"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_rewards_config_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "rewards_config"`)
    }
}
