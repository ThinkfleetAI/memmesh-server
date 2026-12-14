import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds tiktok + square providers to the registry. Both have OAuth2
 * apps — operators can globally configure credentials at
 * /platform/setup/provider-registry (super admin) once they register
 * apps with TikTok for Business and Square Developer respectively.
 */
export class AddTiktokSquareProviders2610000000000 implements MigrationInterface {
    name = 'AddTiktokSquareProviders2610000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            INSERT INTO "provider" (
                "id", "slug", "displayName", "authMode",
                "authorizationUrl", "tokenUrl", "refreshUrl",
                "defaultScopes", "scopeSeparator",
                "categories", "logoUrl"
            ) VALUES (
                'tiktok-seed-prov-0001', 'tiktok-ads', 'TikTok', 'OAUTH2',
                'https://www.tiktok.com/v2/auth/authorize/',
                'https://open.tiktokapis.com/v2/oauth/token/',
                'https://open.tiktokapis.com/v2/oauth/token/',
                ARRAY['user.info.basic', 'video.list', 'video.publish']::text[],
                ',',
                ARRAY['social', 'marketing']::text[],
                'https://logos.composio.dev/api/tiktok'
            )
            ON CONFLICT ("slug") DO NOTHING
        `)

        await queryRunner.query(`
            INSERT INTO "provider" (
                "id", "slug", "displayName", "authMode",
                "authorizationUrl", "tokenUrl", "refreshUrl",
                "defaultScopes", "scopeSeparator",
                "categories", "logoUrl"
            ) VALUES (
                'square-seed-prov-0001', 'squareup', 'Square', 'OAUTH2',
                'https://connect.squareup.com/oauth2/authorize',
                'https://connect.squareup.com/oauth2/token',
                'https://connect.squareup.com/oauth2/token',
                ARRAY['MERCHANT_PROFILE_READ', 'PAYMENTS_READ', 'ORDERS_READ', 'CUSTOMERS_READ', 'CUSTOMERS_WRITE']::text[],
                ' ',
                ARRAY['payments', 'pos', 'commerce']::text[],
                'https://logos.composio.dev/api/square'
            )
            ON CONFLICT ("slug") DO NOTHING
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "provider" WHERE "slug" IN ('tiktok-ads', 'squareup')`)
    }
}
