import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Extend qr_code with lead-capture fields.
 *
 * mode = 'redirect' (default, current behavior — 302 to targetUrl)
 *      | 'capture'  (lands on hosted form → POST creates Customer →
 *                    302 to targetUrl as the thank-you page)
 *
 * captureFields stores which inputs to show on the form, e.g.
 *   { "name": true, "phone": true, "email": true, "address": false }
 *
 * captureHeading / captureSubheading / captureCtaLabel /
 * captureSuccessMessage are customizable copy. Sensible defaults
 * apply if NULL — keeps the create flow simple.
 */
export class AddQrCaptureFields2620000000000 implements MigrationInterface {
    name = 'AddQrCaptureFields2620000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "mode" varchar(20) NOT NULL DEFAULT 'redirect'`)
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "captureFields" jsonb`)
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "captureHeading" text`)
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "captureSubheading" text`)
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "captureCtaLabel" varchar(100)`)
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "captureSuccessMessage" text`)
        // targetUrl gets used as the post-submit redirect for capture mode,
        // so make it nullable (existing redirect-mode rows keep their URLs).
        await queryRunner.query(`ALTER TABLE "qr_code" ALTER COLUMN "targetUrl" DROP NOT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "qr_code" ALTER COLUMN "targetUrl" SET NOT NULL`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "captureSuccessMessage"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "captureCtaLabel"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "captureSubheading"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "captureHeading"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "captureFields"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "mode"`)
    }
}
