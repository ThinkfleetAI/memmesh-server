import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Social Studio — AI Avatar Studio for SMB owners.
 *
 * Tables:
 *   - social_brand_kit: per-project brand identity (one row per project,
 *     unique constraint on projectId)
 *   - social_voice_clone: voice clone per project (provider-managed,
 *     reusable across multiple avatars)
 *   - social_avatar: trained avatar (operator's likeness or stock),
 *     references a voice_clone optionally
 *   - social_video: every generated clip, references avatar + holds
 *     provider job state
 *
 * Sprint 1 ships the schema only — provider integration (HeyGen +
 * ElevenLabs) lands in Sprint 2.
 */
export class AddSocialStudio2670000000000 implements MigrationInterface {
    name = 'AddSocialStudio2670000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_brand_kit" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "logoUrl" text,
                "primaryColor" varchar(16),
                "secondaryColor" varchar(16),
                "fontFamily" varchar(64),
                "watermarkPosition" varchar(20) NOT NULL DEFAULT 'bottom_right',
                "brandVoiceParagraph" text,
                "defaultCaptionTone" varchar(20),
                CONSTRAINT "pk_social_brand_kit" PRIMARY KEY ("id"),
                CONSTRAINT "uq_social_brand_kit_project" UNIQUE ("projectId")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_brand_kit_project" ON "social_brand_kit" ("projectId")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_voice_clone" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "provider" varchar(20) NOT NULL,
                "providerVoiceId" varchar(255),
                "sampleAudioFileId" varchar(21),
                "status" varchar(20) NOT NULL DEFAULT 'draft',
                "errorMessage" text,
                CONSTRAINT "pk_social_voice_clone" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_voice_clone_project" ON "social_voice_clone" ("projectId")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_avatar" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "kind" varchar(20) NOT NULL DEFAULT 'personal',
                "provider" varchar(20) NOT NULL,
                "providerAvatarId" varchar(255),
                "voiceCloneId" varchar(21),
                "status" varchar(20) NOT NULL DEFAULT 'draft',
                "identityVerificationId" varchar(255),
                "consentVerifiedAt" TIMESTAMP WITH TIME ZONE,
                "trainingVideoFileId" varchar(21),
                "previewVideoUrl" text,
                "errorMessage" text,
                "createdByUserId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_social_avatar" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_avatar_project" ON "social_avatar" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_avatar_status" ON "social_avatar" ("projectId", "status")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_video" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "avatarId" varchar(21),
                "prompt" text,
                "script" text NOT NULL,
                "provider" varchar(20) NOT NULL,
                "quality" varchar(20) NOT NULL DEFAULT 'standard',
                "providerJobId" varchar(255),
                "aspectRatio" varchar(20) NOT NULL DEFAULT 'portrait_9_16',
                "status" varchar(20) NOT NULL DEFAULT 'draft',
                "durationSec" double precision,
                "sourceVideoUrl" text,
                "brandedVideoUrl" text,
                "thumbnailUrl" text,
                "caption" text,
                "costCredits" double precision,
                "errorMessage" text,
                "createdByUserId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_social_video" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_video_project" ON "social_video" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_video_avatar" ON "social_video" ("avatarId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_video_status" ON "social_video" ("projectId", "status")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "social_post" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "videoId" varchar(21) NOT NULL,
                "network" varchar(20) NOT NULL,
                "caption" text,
                "scheduledAt" TIMESTAMP WITH TIME ZONE,
                "postedAt" TIMESTAMP WITH TIME ZONE,
                "status" varchar(20) NOT NULL DEFAULT 'scheduled',
                "externalPostId" varchar(255),
                "externalPostUrl" text,
                "errorMessage" text,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_social_post" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_post_project" ON "social_post" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_post_video" ON "social_post" ("videoId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_social_post_status" ON "social_post" ("projectId", "status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "social_post"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "social_video"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "social_avatar"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "social_voice_clone"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "social_brand_kit"`)
    }
}
