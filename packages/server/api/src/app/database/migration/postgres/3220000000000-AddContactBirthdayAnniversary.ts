import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 4 of Rewards — Birthday / Anniversary fields on Contact.
 *
 * Two new optional date columns on `clawdbot_contact`:
 *   - `birthday`        — ISO date `YYYY-MM-DD` (year optional in UI)
 *   - `customerSince`   — ISO date when the contact became a customer
 *
 * A daily worker (registered in chatbot-module) scans contacts whose
 * month + day match today's date and fires BIRTHDAY_TODAY /
 * ANNIVERSARY_TODAY contact events. Engagement rules pick those up
 * via triggerConfig.eventType.
 *
 * No new indices — the worker is a once-daily full scan per project;
 * a partial index on month+day adds storage cost without meaningful
 * win at current contact counts. Re-evaluate if a project ever has
 * 100k+ contacts.
 */
export class AddContactBirthdayAnniversary3220000000000 implements MigrationInterface {
    name = 'AddContactBirthdayAnniversary3220000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            ADD COLUMN IF NOT EXISTS "birthday" date,
            ADD COLUMN IF NOT EXISTS "customerSince" date
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact"
            DROP COLUMN IF EXISTS "customerSince",
            DROP COLUMN IF EXISTS "birthday"
        `)
    }
}
