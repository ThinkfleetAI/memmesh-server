import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Center-logo overlay for QR codes.
 *
 * Adds two nullable columns to `qr_code`:
 *   - centerLogoUrl: image URL the client-side renderer composites into
 *     the center of the QR canvas
 *   - centerLogoCoverage: percentage (10–28) of the QR width covered by
 *     the logo; null = renderer default (22%)
 *
 * Both nullable + no backfill — existing QR codes keep rendering as plain
 * black-and-white until an operator adds a logo.
 */
export class AddQrCodeCenterLogo3080000000000 implements MigrationInterface {
    name = 'AddQrCodeCenterLogo3080000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "qr_code"
            ADD COLUMN IF NOT EXISTS "centerLogoUrl" text,
            ADD COLUMN IF NOT EXISTS "centerLogoCoverage" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "qr_code"
            DROP COLUMN IF EXISTS "centerLogoCoverage",
            DROP COLUMN IF EXISTS "centerLogoUrl"
        `)
    }
}
