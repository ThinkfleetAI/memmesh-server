import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Widen `social_studio_template.thumbnailUrl` from varchar(500) to text.
 *
 * The seed catalog now ships inline SVG data: URIs as default thumbnails
 * (so the gallery renders without a CDN round-trip). Encoded SVGs run
 * 1.5-3 KB, well past the 500-char ceiling — boot-time seeder upserts
 * fail with `value too long for type character varying(500)`, taking
 * down the api pod.
 *
 * `text` has no length cap and stores inline up to TOAST threshold.
 */
export class WidenSocialStudioThumbnailUrl2860000000000 implements MigrationInterface {
    name = 'WidenSocialStudioThumbnailUrl2860000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "social_studio_template" ALTER COLUMN "thumbnailUrl" TYPE text`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "social_studio_template" ALTER COLUMN "thumbnailUrl" TYPE varchar(500)`)
    }
}
