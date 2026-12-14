import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * QR codes — third mode: LANDING_PAGE.
 *
 * Adds a nullable foreign reference from qr_code to landing_page so a QR
 * scan can route to one of the operator's branded landing pages (typically
 * one with a PromoClaim block — gated discount-code reveal). No FK
 * constraint by design: deleting a landing page shouldn't cascade-break a
 * QR sticker that's already in the wild — instead the public scan handler
 * falls back to a "link not found" page when the referenced landing page
 * is gone.
 */
export class AddQrLandingPageMode2740000000000 implements MigrationInterface {
    name = 'AddQrLandingPageMode2740000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "qr_code" ADD COLUMN IF NOT EXISTS "landingPageId" varchar(21)`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_qr_code_landing_page" ON "qr_code" ("landingPageId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_qr_code_landing_page"`)
        await queryRunner.query(`ALTER TABLE "qr_code" DROP COLUMN IF EXISTS "landingPageId"`)
    }
}
