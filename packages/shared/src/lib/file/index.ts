import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { ApId } from '../common/id-generator'

export type FileId = ApId

export enum FileType {
    UNKNOWN = 'UNKNOWN',
    FLOW_RUN_LOG = 'FLOW_RUN_LOG',
    PACKAGE_ARCHIVE = 'PACKAGE_ARCHIVE',
    FLOW_STEP_FILE = 'FLOW_STEP_FILE',
    SAMPLE_DATA = 'SAMPLE_DATA',
    /* 
    @deprecated activepieces no longer stores trigger payload 
    */
    TRIGGER_PAYLOAD = 'TRIGGER_PAYLOAD',
    SAMPLE_DATA_INPUT = 'SAMPLE_DATA_INPUT',
    TRIGGER_EVENT_FILE = 'TRIGGER_EVENT_FILE',
    PROJECT_RELEASE = 'PROJECT_RELEASE',
    FLOW_VERSION_BACKUP = 'FLOW_VERSION_BACKUP',

    /**
     * Platform public assets, like logos, should be stored in the database.
     */
    PLATFORM_ASSET = 'PLATFORM_ASSET',
    /**
     * User profile pictures, should be stored in the database.
     */
    USER_PROFILE_PICTURE = 'USER_PROFILE_PICTURE',
    KNOWLEDGE_BASE_DOCUMENT = 'KNOWLEDGE_BASE_DOCUMENT',
    CHAT_ATTACHMENT = 'CHAT_ATTACHMENT',
    /**
     * Multimodal memory attachment — image or audio blob referenced
     * by a memory item. The mime type lives on metadata.mimeType of
     * the linked memory; the file row itself just carries the bytes.
     */
    MEMORY_ATTACHMENT = 'MEMORY_ATTACHMENT',
    /**
     * Documents created by agents in the project document repository.
     * Persistent — not subject to retention-based cleanup.
     */
    AGENT_DOCUMENT = 'AGENT_DOCUMENT',
    /**
     * A generated bulk memory-export artifact (gzipped JSON/JSONL/CSV of a
     * project's memory corpus), produced asynchronously by the
     * MEMORY_EXPORT_RUN system job and downloaded from the Exports surface.
     */
    MEMORY_EXPORT = 'MEMORY_EXPORT',
    /** Source training video an operator records to train an avatar. */
    SOCIAL_AVATAR_TRAINING_VIDEO = 'SOCIAL_AVATAR_TRAINING_VIDEO',
    /** Source audio sample for ElevenLabs voice clone. */
    SOCIAL_VOICE_SAMPLE = 'SOCIAL_VOICE_SAMPLE',
    /** Final branded video produced by Social Studio. */
    SOCIAL_VIDEO_OUTPUT = 'SOCIAL_VIDEO_OUTPUT',
    /** Operator-uploaded asset used inside the Social Studio editor —
     *  image, video, or audio dropped onto the timeline. Persists for
     *  the life of the project; cleaned up via project deletion. */
    SOCIAL_EDITOR_ASSET = 'SOCIAL_EDITOR_ASSET',
    /** Generated social-media thumbnail (Thumbnail Studio).
     *  Persists for the life of the project; cleaned up via project deletion. */
    SOCIAL_THUMBNAIL = 'SOCIAL_THUMBNAIL',
}
export enum FileCompression {
    NONE = 'NONE',
    GZIP = 'GZIP',
}

export enum FileLocation {
    S3 = 'S3',
    DB = 'DB',
}

export const File = Type.Object({
    ...BaseModelSchema,
    projectId: Type.Optional(Type.String()),
    platformId: Type.Optional(Type.String()),
    type: Type.Enum(FileType),
    compression: Type.Enum(FileCompression),
    data: Type.Optional(Type.Unknown()),
    location: Type.Enum(FileLocation),
    size: Type.Optional(Type.Number()),
    fileName: Type.Optional(Type.String()),
    s3Key: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.String())),
})

export type File = Static<typeof File> & {
    data: Buffer
}