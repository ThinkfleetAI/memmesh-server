import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Carry the memory product's per-month usage caps from Lago entitlements
 * into platform_license_state so the Rust engine can later enforce them.
 *
 * Mirrors the existing memoryCap sync, but for the monthly-metered features:
 *
 *   - memory.events_ingested.included_monthly → eventsMonthlyLimit
 *   - memory.predictions.included_monthly     → predictionsMonthlyLimit
 *   - memory.active_triggers.limit            → behaviorsLimit
 *
 * All three default to -1 = unlimited. The engine already treats a negative
 * memoryCap as unlimited; we reuse that convention here so an un-metered
 * (legacy / pre-sync) row is permissive rather than accidentally zero-capped.
 * Monthly metering is opt-in: a plan that doesn't attach the feature gets
 * unlimited, not blocked.
 */
export class AddMemoryUsageCaps3570000000000 implements MigrationInterface {
    name = 'AddMemoryUsageCaps3570000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_license_state"
              ADD COLUMN IF NOT EXISTS "eventsMonthlyLimit" bigint NOT NULL DEFAULT -1
        `)
        await queryRunner.query(`
            ALTER TABLE "platform_license_state"
              ADD COLUMN IF NOT EXISTS "predictionsMonthlyLimit" bigint NOT NULL DEFAULT -1
        `)
        await queryRunner.query(`
            ALTER TABLE "platform_license_state"
              ADD COLUMN IF NOT EXISTS "behaviorsLimit" bigint NOT NULL DEFAULT -1
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_license_state" DROP COLUMN IF EXISTS "behaviorsLimit"
        `)
        await queryRunner.query(`
            ALTER TABLE "platform_license_state" DROP COLUMN IF EXISTS "predictionsMonthlyLimit"
        `)
        await queryRunner.query(`
            ALTER TABLE "platform_license_state" DROP COLUMN IF EXISTS "eventsMonthlyLimit"
        `)
    }
}
