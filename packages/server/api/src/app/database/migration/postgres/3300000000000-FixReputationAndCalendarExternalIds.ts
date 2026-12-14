import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Heal existing app_connection rows that were created with the
 * source-registry's old generic externalIds (`gbp-primary` /
 * `calendar-primary`) before the registry was switched to the
 * canonical the platform constants:
 *   - growth_reputation_profile  (REPUTATION_PROFILE_EXTERNAL_ID)
 *   - growth_receptionist_calendar (RECEPTIONIST_CALENDAR_EXTERNAL_ID)
 *
 * Without this migration, projects that already connected GBP or a
 * calendar via the /setup onboarding tile have an
 * app_connection row that the reputation-integration-service and
 * calendar-integration-service can't find — review sync silently
 * drops the project, receptionist treats calendar as unconfigured.
 *
 * Bump:
 *   gbp-primary       (pieceName=@activepieces/piece-google-my-business)
 *     → growth_reputation_profile
 *   calendar-primary  (pieceName=@activepieces/piece-google-calendar)
 *     → growth_receptionist_calendar
 *   calendar-primary  (pieceName=@activepieces/piece-microsoft-outlook-calendar)
 *     → growth_receptionist_calendar
 *
 * Idempotent — WHERE filters mean a re-run is a no-op.
 */
export class FixReputationAndCalendarExternalIds3300000000000 implements MigrationInterface {
    name = 'FixReputationAndCalendarExternalIds3300000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Reputation — Google Business Profile.
        await queryRunner.query(`
            UPDATE "app_connection"
            SET "externalId" = 'growth_reputation_profile'
            WHERE "externalId" = 'gbp-primary'
              AND "pieceName" = '@activepieces/piece-google-my-business'
        `)

        // Calendar — Google + Outlook.
        await queryRunner.query(`
            UPDATE "app_connection"
            SET "externalId" = 'growth_receptionist_calendar'
            WHERE "externalId" = 'calendar-primary'
              AND "pieceName" IN (
                '@activepieces/piece-google-calendar',
                '@activepieces/piece-microsoft-outlook-calendar'
              )
        `)
    }

    public async down(): Promise<void> {
        // No-op. The old generic externalIds collided across pieces
        // (`calendar-primary` was shared between Google + Outlook),
        // so an automated rollback can't reconstruct the original
        // mapping. Restore from backup if rollback is required.
    }
}
