import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Piece-to-provider mapping for backfilling existing connections.
 * Maps piece short names to the provider slug used in the provider registry.
 */
const PIECE_TO_PROVIDER: Record<string, string> = {
    // Google
    'gmail': 'google',
    'google-sheets': 'google',
    'google-calendar': 'google',
    'google-drive': 'google',
    'google-docs': 'google',
    'google-contacts': 'google',
    'google-tasks': 'google',
    'google-slides': 'google',
    'google-forms': 'google',
    'google-cloud-storage': 'google',
    'google-my-business': 'google',
    'google-search-console': 'google',
    'googlechat': 'google',
    'youtube': 'google',
    'google-ads': 'google',
    'google-analytics': 'google',
    // Microsoft
    'microsoft-outlook': 'microsoft',
    'microsoft-outlook-calendar': 'microsoft',
    'microsoft-teams': 'microsoft',
    'microsoft-onedrive': 'microsoft',
    'microsoft-onenote': 'microsoft',
    'microsoft-sharepoint': 'microsoft',
    'microsoft-excel-365': 'microsoft',
    'microsoft-todo': 'microsoft',
    'microsoft-365-people': 'microsoft',
    'microsoft-365-planner': 'microsoft',
    'microsoft-power-bi': 'microsoft',
    'microsoft-dynamics-365-business-central': 'microsoft-business-central',
    'microsoft-dynamics-crm': 'microsoft',
    // Dev
    'github': 'github',
    'gitlab': 'gitlab',
    'bitbucket': 'bitbucket',
    'jira-cloud': 'jira',
    'confluence': 'confluence',
    'linear': 'linear',
    // Communication
    'slack': 'slack',
    'discord': 'discord',
    'zoom': 'zoom',
    // CRM
    'hubspot': 'hubspot',
    'salesforce': 'salesforce',
    'pipedrive': 'pipedrive',
    // Productivity
    'notion': 'notion',
    'airtable': 'airtable',
    'asana': 'asana',
    'trello': 'trello',
    'monday': 'monday',
    'clickup': 'clickup',
    // Storage
    'dropbox': 'dropbox',
    'box': 'box',
    // Social
    'twitter': 'twitter-v2',
    'linkedin': 'linkedin',
    'facebook-pages': 'facebook',
    'instagram-business': 'instagram',
    'reddit': 'reddit',
}

export class AddProviderSlugToConnection2040000000000 implements MigrationInterface {
    name = 'AddProviderSlugToConnection2040000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add column
        await queryRunner.query(`
            ALTER TABLE "app_connection"
            ADD COLUMN IF NOT EXISTS "providerSlug" varchar(255) NULL
        `)

        // Add index
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_app_connection_provider_slug"
            ON "app_connection" ("providerSlug")
        `)

        // Backfill existing connections using the piece-to-provider mapping
        for (const [pieceSuffix, providerSlug] of Object.entries(PIECE_TO_PROVIDER)) {
            await queryRunner.query(`
                UPDATE "app_connection"
                SET "providerSlug" = $1
                WHERE "pieceName" LIKE $2
                AND "providerSlug" IS NULL
            `, [providerSlug, `%piece-${pieceSuffix}`])
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DROP INDEX IF EXISTS "idx_app_connection_provider_slug"
        `)
        await queryRunner.query(`
            ALTER TABLE "app_connection"
            DROP COLUMN IF EXISTS "providerSlug"
        `)
    }
}
