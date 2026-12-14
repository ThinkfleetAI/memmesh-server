import { Type, Static } from '@sinclair/typebox'
import { SAFE_STRING_PATTERN } from '../common'
import { Nullable } from '../common/base-model'
import { Metadata } from '../common/metadata'
import { PiecesFilterType, ProjectIcon, ProjectType } from './project'

export const CreatePlatformProjectRequest = Type.Object({
    displayName: Type.String({ pattern: SAFE_STRING_PATTERN }),
    externalId: Nullable(Type.String()),
    metadata: Nullable(Metadata),
    maxConcurrentJobs: Nullable(Type.Number()),
})
export type CreatePlatformProjectRequest = Static<typeof CreatePlatformProjectRequest>

export const UpdateProjectPlatformRequest = Type.Object({
    displayName: Type.Optional(Type.String({ pattern: SAFE_STRING_PATTERN })),
    externalId: Type.Optional(Type.String()),
    releasesEnabled: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Metadata),
    icon: Type.Optional(ProjectIcon),
    plan: Type.Optional(Type.Object({
        pieces: Type.Optional(Type.Array(Type.String({}))),
        piecesFilterType: Type.Optional(Type.Enum(PiecesFilterType)),
    })),
})
export type UpdateProjectPlatformRequest = Static<typeof UpdateProjectPlatformRequest>

export const ListProjectRequestForPlatformQueryParams = Type.Object({
    displayName: Type.Optional(Type.String()),
    externalId: Type.Optional(Type.String()),
    types: Type.Optional(Type.Array(Type.Enum(ProjectType))),
    cursor: Type.Optional(Type.String({})),
    limit: Type.Optional(Type.Number({})),
})
export type ListProjectRequestForPlatformQueryParams = Static<typeof ListProjectRequestForPlatformQueryParams>
