import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

export const IntegrationConfig = Type.Object({
    ...BaseModelSchema,
    platformId: Nullable(Type.String()),
    projectId: Nullable(Type.String()),
    providerSlug: Type.String(),
    clientId: Type.String(),
    scopes: Type.Optional(Type.Array(Type.String())),
    additionalConfig: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    enabled: Type.Boolean(),
    lastTestedAt: Nullable(Type.String()),
    lastTestStatus: Nullable(Type.Union([Type.Literal('success'), Type.Literal('failed')])),
    lastTestError: Nullable(Type.String()),
})
export type IntegrationConfig = Static<typeof IntegrationConfig>

export const IntegrationConfigWithoutSecret = Type.Omit(IntegrationConfig, [])
export type IntegrationConfigWithoutSecret = Static<typeof IntegrationConfigWithoutSecret>

export const UpsertIntegrationConfigRequest = Type.Object({
    providerSlug: Type.String(),
    clientId: Type.String({ minLength: 1 }),
    clientSecret: Type.String({ minLength: 1 }),
    scopes: Type.Optional(Type.Array(Type.String())),
    additionalConfig: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    projectId: Type.Optional(Type.String()),
})
export type UpsertIntegrationConfigRequest = Static<typeof UpsertIntegrationConfigRequest>

export const ListIntegrationConfigsRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
    providerSlug: Type.Optional(Type.String()),
    projectId: Type.Optional(Type.String()),
})
export type ListIntegrationConfigsRequest = Static<typeof ListIntegrationConfigsRequest>
