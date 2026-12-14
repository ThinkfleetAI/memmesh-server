import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `editorDocument` JSONB column to `social_video`.
 *
 * Backs the new Social Studio timeline editor — operators open a
 * video, build a multi-track composition, autosave the full document
 * here, and Remotion renders straight from this JSON. Nullable so
 * existing avatar-only videos continue to validate; the editor route
 * fills it in on first open from the appropriate template seed.
 */
export class AddEditorDocumentToSocialVideo2910000000000 implements MigrationInterface {
    name = 'AddEditorDocumentToSocialVideo2910000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "social_video" ADD COLUMN "editorDocument" jsonb`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "social_video" DROP COLUMN "editorDocument"`)
    }
}
