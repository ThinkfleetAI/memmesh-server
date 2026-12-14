import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds project-level claim URL base to engagement settings. When set,
 * the lattice offer-copy generator instructs the LLM to include
 * "<claimUrlBase>/<promoCode>" in every variant so winback messages
 * carry trackable deep-links instead of bare promo codes. Optional —
 * existing projects keep working unchanged when null.
 *
 * Stored on engagement_settings (project-scoped) rather than per-rule
 * so operators set it once and every rule benefits. Per-rule override
 * is not in v1; add to actionConfig later if needed.
 */
export class AddEngagementClaimUrlBase3150000000000 implements MigrationInterface {
    name = 'AddEngagementClaimUrlBase3150000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_settings"
            ADD COLUMN IF NOT EXISTS "claimUrlBase" character varying(512)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_settings"
            DROP COLUMN IF EXISTS "claimUrlBase"
        `)
    }
}
