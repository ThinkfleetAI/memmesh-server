import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'

export enum AiDeveloperAccountProvider {
    ANTHROPIC = 'anthropic',
    OPENAI = 'openai',
    GOOGLE = 'google',
    AWS_BEDROCK = 'aws_bedrock',
    AZURE_OPENAI = 'azure_openai',
    GITHUB_COPILOT = 'github_copilot',
    CURSOR = 'cursor',
}

export enum AiDeveloperAccountType {
    API_KEY = 'api_key',
    SUBSCRIPTION = 'subscription',
}

export enum AiDeveloperAccountStatus {
    ACTIVE = 'active',
    SUSPENDED = 'suspended',
    EXPIRED = 'expired',
    PENDING = 'pending',
}

export const AiDeveloperAccount = Type.Object({
    ...BaseModelSchema,
    platformId: Type.String(),
    userId: Nullable(Type.String()),
    provider: Type.Enum(AiDeveloperAccountProvider),
    accountType: Type.Enum(AiDeveloperAccountType),
    displayName: Type.String(),
    status: Type.Enum(AiDeveloperAccountStatus),
    apiKeyHint: Nullable(Type.String()),
    keyCreatedAt: Nullable(Type.String()),
    keyExpiresAt: Nullable(Type.String()),
    subscriptionPlan: Nullable(Type.String()),
    subscriptionCostMonthly: Nullable(Type.Number()),
    renewalDate: Nullable(Type.String()),
    lastUsedAt: Nullable(Type.String()),
    totalTokensUsed: Type.Number(),
    totalCostUsd: Type.Number(),
    teamId: Nullable(Type.String()),
    notes: Nullable(Type.String()),
})
export type AiDeveloperAccount = Static<typeof AiDeveloperAccount>

export const CreateAiDeveloperAccountRequest = Type.Object({
    provider: Type.Enum(AiDeveloperAccountProvider),
    accountType: Type.Enum(AiDeveloperAccountType),
    displayName: Type.String({ minLength: 1, maxLength: 256 }),
    userId: Type.Optional(Type.String()),
    apiKey: Type.Optional(Type.String()),
    subscriptionPlan: Type.Optional(Type.String()),
    subscriptionCostMonthly: Type.Optional(Type.Number()),
    renewalDate: Type.Optional(Type.String()),
    notes: Type.Optional(Type.String()),
})
export type CreateAiDeveloperAccountRequest = Static<typeof CreateAiDeveloperAccountRequest>

export const UpdateAiDeveloperAccountRequest = Type.Partial(Type.Object({
    displayName: Type.String({ minLength: 1, maxLength: 256 }),
    status: Type.Enum(AiDeveloperAccountStatus),
    userId: Nullable(Type.String()),
    subscriptionPlan: Type.Optional(Type.String()),
    subscriptionCostMonthly: Type.Optional(Type.Number()),
    renewalDate: Type.Optional(Type.String()),
    notes: Type.Optional(Type.String()),
}))
export type UpdateAiDeveloperAccountRequest = Static<typeof UpdateAiDeveloperAccountRequest>
