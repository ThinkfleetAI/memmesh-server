import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

export enum KnowledgeBaseSourceProvider {
    WEB_URL = 'web-url',
    NOTION = 'notion',
    GOOGLE_DOCS = 'google-docs',
    ONENOTE = 'onenote',
    GOOGLE_DRIVE = 'google-drive',
    ONEDRIVE = 'onedrive',
    S3 = 's3',
    BOX = 'box',
    DROPBOX = 'dropbox',
    SHAREPOINT = 'sharepoint',
}

export enum KnowledgeBaseSourceStatus {
    ACTIVE = 'ACTIVE',
    SYNCING = 'SYNCING',
    ERROR = 'ERROR',
    PAUSED = 'PAUSED',
}

export const KnowledgeBaseSource = Type.Object({
    ...BaseModelSchema,
    knowledgeBaseId: Type.String(),
    projectId: Type.String(),
    provider: Type.Enum(KnowledgeBaseSourceProvider),
    connectionId: Nullable(Type.String()),
    config: Type.Unknown(),
    syncSchedule: Type.String(),
    lastSyncedAt: Nullable(Type.String()),
    status: Type.Enum(KnowledgeBaseSourceStatus),
    lastError: Nullable(Type.String()),
    externalIdMap: Type.Unknown(),
})
export type KnowledgeBaseSource = Static<typeof KnowledgeBaseSource>

export const CreateKnowledgeBaseSourceRequest = Type.Object({
    provider: Type.Enum(KnowledgeBaseSourceProvider),
    connectionId: Type.Optional(Type.String()),
    config: Type.Unknown(),
    syncSchedule: Type.Optional(Type.String()),
})
export type CreateKnowledgeBaseSourceRequest = Static<typeof CreateKnowledgeBaseSourceRequest>

export const UpdateKnowledgeBaseSourceRequest = Type.Partial(Type.Object({
    config: Type.Unknown(),
    syncSchedule: Type.String(),
    status: Type.Enum(KnowledgeBaseSourceStatus),
}))
export type UpdateKnowledgeBaseSourceRequest = Static<typeof UpdateKnowledgeBaseSourceRequest>
