import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * QR primitive — operator generates a trackable QR code linked to any
 * URL (booking link, landing page, review request, contact card).
 * Every scan hits /v1/qr/:slug → 302 to targetUrl + increment scanCount.
 *
 * Slug is the public, short, URL-safe identifier (e.g. 'abc123').
 * Operators can pick their own slug for memorability or accept the
 * auto-generated one. Unique within a project.
 */
export class AddQrCodes2600000000000 implements MigrationInterface {
    name = 'AddQrCodes2600000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "qr_code" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "slug" varchar(64) NOT NULL,
                "name" varchar(255) NOT NULL,
                "targetUrl" text NOT NULL,
                "description" text,
                "scanCount" integer NOT NULL DEFAULT 0,
                "lastScannedAt" TIMESTAMP WITH TIME ZONE,
                "enabled" boolean NOT NULL DEFAULT true,
                "metadata" jsonb,
                CONSTRAINT "pk_qr_code" PRIMARY KEY ("id"),
                CONSTRAINT "uq_qr_code_slug" UNIQUE ("slug")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_qr_code_project" ON "qr_code" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_qr_code_slug" ON "qr_code" ("slug")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "qr_code"`)
    }
}
