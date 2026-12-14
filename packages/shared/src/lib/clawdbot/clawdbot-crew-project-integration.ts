import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

// ── Enums ──

export enum IntegrationType {
    JIRA = 'jira',
    GITHUB_ISSUES = 'github_issues',
}

export enum SyncDirection {
    IMPORT_ONLY = 'import_only',
    EXPORT_ONLY = 'export_only',
    TWO_WAY = 'two_way',
}

export enum SyncStatus {
    SUCCESS = 'success',
    ERROR = 'error',
}

export enum RepoProvider {
    GITHUB = 'github',
    GITLAB = 'gitlab',
    AZURE_DEVOPS = 'azdo',
    BITBUCKET = 'bitbucket',
}

// ── Integration Config (discriminated by integrationType) ──

export const JiraIntegrationConfig = Type.Object({
    baseUrl: Type.String(),
    projectKey: Type.Optional(Type.String()),
    sprintId: Type.Optional(Type.String()),
    jql: Type.Optional(Type.String()),
})
export type JiraIntegrationConfig = Static<typeof JiraIntegrationConfig>

export const GitHubIssuesIntegrationConfig = Type.Object({
    owner: Type.String(),
    repo: Type.String(),
    labels: Type.Optional(Type.String()),
})
export type GitHubIssuesIntegrationConfig = Static<typeof GitHubIssuesIntegrationConfig>

// ── Entity Schemas ──

export const CrewProjectIntegration = Type.Object({
    ...BaseModelSchema,
    crewProjectId: ApId,
    integrationType: Type.Enum(IntegrationType),
    connectionId: Nullable(Type.String()),
    config: Type.Unknown(),
    syncDirection: Type.Enum(SyncDirection),
    enabled: Type.Boolean(),
    lastSyncAt: Nullable(Type.String()),
    lastSyncStatus: Nullable(Type.Enum(SyncStatus)),
    lastSyncError: Nullable(Type.String()),
    webhookSecret: Type.Optional(Nullable(Type.String())),
    webhookId: Type.Optional(Nullable(Type.String())),
})
export type CrewProjectIntegration = Static<typeof CrewProjectIntegration>

export const CrewProjectRepository = Type.Object({
    ...BaseModelSchema,
    crewProjectId: ApId,
    name: Type.String(),
    provider: Type.Enum(RepoProvider),
    repoUrl: Type.String(),
    defaultBranch: Type.String(),
    connectionId: Nullable(Type.String()),
})
export type CrewProjectRepository = Static<typeof CrewProjectRepository>

// ── Preview Item (for cherry-pick import) ──

export const ExternalPreviewItem = Type.Object({
    externalId: Type.String(),
    title: Type.String(),
    description: Nullable(Type.String()),
    status: Type.String(),
    externalUrl: Nullable(Type.String()),
    alreadyImported: Type.Boolean(),
    issueType: Nullable(Type.String()),
    priority: Nullable(Type.String()),
    assignee: Nullable(Type.String()),
    labels: Type.Array(Type.String()),
})
export type ExternalPreviewItem = Static<typeof ExternalPreviewItem>

// ── Request Schemas ──

export const CreateIntegrationRequest = Type.Object({
    integrationType: Type.Enum(IntegrationType),
    connectionId: Type.Optional(Type.String({ minLength: 1 })),
    config: Type.Unknown(),
    syncDirection: Type.Optional(Type.Enum(SyncDirection)),
})
export type CreateIntegrationRequest = Static<typeof CreateIntegrationRequest>

export const UpdateIntegrationRequest = Type.Partial(Type.Object({
    connectionId: Type.String({ minLength: 1 }),
    config: Type.Unknown(),
    syncDirection: Type.Enum(SyncDirection),
    enabled: Type.Boolean(),
}))
export type UpdateIntegrationRequest = Static<typeof UpdateIntegrationRequest>

export const ImportSelectedItemsRequest = Type.Object({
    externalIds: Type.Array(Type.String(), { minItems: 1 }),
    targetColumnId: Type.Optional(Type.String()),
})
export type ImportSelectedItemsRequest = Static<typeof ImportSelectedItemsRequest>

export const ImportSelectedItemsResponse = Type.Object({
    imported: Type.Number(),
    skipped: Type.Number(),
})
export type ImportSelectedItemsResponse = Static<typeof ImportSelectedItemsResponse>

export const CreateRepositoryRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    provider: Type.Enum(RepoProvider),
    repoUrl: Type.String({ minLength: 1 }),
    defaultBranch: Type.Optional(Type.String()),
    connectionId: Type.Optional(Type.String()),
})
export type CreateRepositoryRequest = Static<typeof CreateRepositoryRequest>

export const UpdateRepositoryRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    defaultBranch: Type.String(),
    connectionId: Nullable(Type.String()),
}))
export type UpdateRepositoryRequest = Static<typeof UpdateRepositoryRequest>

export const TestAccessResponse = Type.Object({
    success: Type.Boolean(),
    error: Type.Optional(Type.String()),
})
export type TestAccessResponse = Static<typeof TestAccessResponse>
