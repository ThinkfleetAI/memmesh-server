import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum ComposioIntegrationStatus {
    ACTIVE = 'ACTIVE',
    ERROR = 'ERROR',
}

export const ComposioIntegration = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    platformId: ApId,
    composioSlug: Type.String(),
    composioAccountId: Type.String(),
    displayName: Type.String(),
    composioAppName: Type.String(),
    composioLogo: Nullable(Type.String()),
    status: Type.Enum(ComposioIntegrationStatus),
})
export type ComposioIntegration = Static<typeof ComposioIntegration>

export const CreateComposioIntegrationRequest = Type.Object({
    composioSlug: Type.String(),
    displayName: Type.String(),
})
export type CreateComposioIntegrationRequest = Static<typeof CreateComposioIntegrationRequest>

export const ListComposioIntegrationRequest = Type.Object({
    projectId: ApId,
})
export type ListComposioIntegrationRequest = Static<typeof ListComposioIntegrationRequest>
