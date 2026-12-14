import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'

export enum WorkspaceRuntimeType {
    KUBERNETES = 'kubernetes',
    DOCKER = 'docker',
    LOCAL = 'local',
}

export enum WorkspacePodStatus {
    PROVISIONING = 'provisioning',
    RUNNING = 'running',
    STOPPING = 'stopping',
    STOPPED = 'stopped',
    ERROR = 'error',
}

export const WorkspacePod = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    chatbotId: Type.String(),
    chatbotName: Type.Optional(Nullable(Type.String())),
    runtimeType: Type.Enum(WorkspaceRuntimeType),
    containerId: Nullable(Type.String()),
    gatewayUrl: Nullable(Type.String()),
    authToken: Nullable(Type.String()),
    status: Type.Enum(WorkspacePodStatus),
    cpu: Type.String(),
    memory: Type.String(),
    storageSizeGb: Type.Number(),
    errorMessage: Nullable(Type.String()),
    startedAt: Nullable(Type.String()),
    stoppedAt: Nullable(Type.String()),
    desktopEnabled: Type.Boolean({ default: false }),
    vncUrl: Nullable(Type.String()),
})
export type WorkspacePod = Static<typeof WorkspacePod>

export const CreateWorkspaceParams = Type.Object({
    projectId: Type.String(),
    chatbotId: Type.String(),
    cpu: Type.Optional(Type.String()),
    memory: Type.Optional(Type.String()),
    storageSizeGb: Type.Optional(Type.Number()),
})
export type CreateWorkspaceParams = Static<typeof CreateWorkspaceParams>

export const WorkspaceInfo = Type.Object({
    workspaceId: Type.String(),
    containerId: Nullable(Type.String()),
    gatewayUrl: Nullable(Type.String()),
    status: Type.Enum(WorkspacePodStatus),
})
export type WorkspaceInfo = Static<typeof WorkspaceInfo>

// ─── Workspace Coding Agent Providers ──────────────────────────────

export enum WorkspaceProvider {
    CLAUDE_CODE = 'claude_code',
    OPENAI_CODEX = 'openai_codex',
}

export enum WorkspaceAuthMethod {
    /** User signs into their own subscription (Claude Pro/Team, Codex Pro) */
    SUBSCRIPTION = 'subscription',
    /** User provides their own API key (Anthropic, OpenAI) */
    API_KEY = 'api_key',
}

export enum WorkspaceSessionStatus {
    ACTIVE = 'active',
    HIBERNATED = 'hibernated',
    TERMINATED = 'terminated',
}

/** @deprecated Use WorkspaceAuthMethod instead */
export const ClaudeAuthMethod = WorkspaceAuthMethod

export enum WorkspaceMcpToolCategory {
    DEPLOY = 'deploy',
    CONNECTIONS = 'connections',
    FLOWS = 'flows',
    KNOWLEDGE_BASE = 'knowledge_base',
    DATABASE = 'database',
    DOCUMENTS = 'documents',
}

/**
 * Per-user workspace provider configuration.
 * Stored per project — a user can have different providers configured per project.
 */
export const WorkspaceProviderConfig = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    userId: Type.String(),
    provider: Type.Enum(WorkspaceProvider),
    authMethod: Type.Enum(WorkspaceAuthMethod),
    /** Encrypted API key or OAuth token — never returned to frontend */
    credentialEncrypted: Nullable(Type.String()),
    /** Whether this config is ready to use (credential validated) */
    isConfigured: Type.Boolean(),
    /** Display label, e.g. "My Claude Pro" */
    label: Nullable(Type.String()),
})
export type WorkspaceProviderConfig = Static<typeof WorkspaceProviderConfig>

export const UpsertWorkspaceProviderConfigRequest = Type.Object({
    provider: Type.Enum(WorkspaceProvider),
    authMethod: Type.Enum(WorkspaceAuthMethod),
    /** Raw credential (API key or OAuth token) — encrypted before storage */
    credential: Type.Optional(Type.String()),
    label: Type.Optional(Type.String()),
})
export type UpsertWorkspaceProviderConfigRequest = Static<typeof UpsertWorkspaceProviderConfigRequest>

/** Safe version returned to frontend (no credential) */
export const WorkspaceProviderConfigSafe = Type.Object({
    id: Type.String(),
    provider: Type.Enum(WorkspaceProvider),
    authMethod: Type.Enum(WorkspaceAuthMethod),
    isConfigured: Type.Boolean(),
    label: Nullable(Type.String()),
    created: Type.String(),
    updated: Type.String(),
})
export type WorkspaceProviderConfigSafe = Static<typeof WorkspaceProviderConfigSafe>

export const WorkspaceSession = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    userId: Type.String(),
    workspacePodId: Nullable(Type.String()),
    status: Type.Enum(WorkspaceSessionStatus),
    provider: Type.Enum(WorkspaceProvider),
    authMethod: Type.Enum(WorkspaceAuthMethod),
    credentialEncrypted: Nullable(Type.String()),
    mcpToolsEnabled: Type.Array(Type.Enum(WorkspaceMcpToolCategory)),
    lastActivityAt: Nullable(Type.String()),
    billedMinutes: Type.Number({ default: 0 }),
    hibernateAfterIdleMinutes: Type.Number({ default: 30 }),
    maxDailyMinutes: Nullable(Type.Number()),
})
export type WorkspaceSession = Static<typeof WorkspaceSession>

export const CreateWorkspaceSessionRequest = Type.Object({
    provider: Type.Enum(WorkspaceProvider),
    authMethod: Type.Enum(WorkspaceAuthMethod),
    /** Raw credential — only needed if not already saved in provider config */
    credential: Type.Optional(Type.String()),
    mcpToolsEnabled: Type.Optional(Type.Array(Type.Enum(WorkspaceMcpToolCategory))),
    hibernateAfterIdleMinutes: Type.Optional(Type.Number({ minimum: 5, maximum: 480 })),
    maxDailyMinutes: Type.Optional(Type.Number({ minimum: 1 })),
})
export type CreateWorkspaceSessionRequest = Static<typeof CreateWorkspaceSessionRequest>

/** Provider metadata for the frontend */
export const WORKSPACE_PROVIDERS = {
    [WorkspaceProvider.CLAUDE_CODE]: {
        name: 'Claude Code',
        vendor: 'Anthropic',
        description: 'Claude Code by Anthropic — AI coding agent with deep project understanding.',
        apiKeyUrl: 'https://console.anthropic.com/settings/keys',
        subscriptionUrl: 'https://claude.ai/settings/billing',
        icon: 'terminal',
    },
    [WorkspaceProvider.OPENAI_CODEX]: {
        name: 'Codex',
        vendor: 'OpenAI',
        description: 'Codex by OpenAI — cloud-based coding agent that runs in a sandbox.',
        apiKeyUrl: 'https://platform.openai.com/api-keys',
        subscriptionUrl: 'https://chatgpt.com/settings',
        icon: 'code',
    },
} as const

// ─── Publish Gate ───────────────────────────────────────────────────

export enum PublishGateStatus {
    PENDING_REVIEW = 'pending_review',
    APPROVED = 'approved',
    REJECTED = 'rejected',
    DEPLOYED = 'deployed',
}

export const PublishRequest = Type.Object({
    ...BaseModelSchema,
    workspaceSessionId: Type.String(),
    projectId: Type.String(),
    prUrl: Type.String(),
    prBranch: Nullable(Type.String()),
    title: Type.String(),
    description: Nullable(Type.String()),
    status: Type.Enum(PublishGateStatus),
    securityScanPassed: Nullable(Type.Boolean()),
    securityScanResults: Nullable(Type.Unknown()),
    reviewedBy: Nullable(Type.String()),
    reviewedAt: Nullable(Type.String()),
    deployedAt: Nullable(Type.String()),
})
export type PublishRequest = Static<typeof PublishRequest>

export const CreatePublishRequestBody = Type.Object({
    prUrl: Type.String(),
    prBranch: Type.Optional(Type.String()),
    title: Type.String(),
    description: Type.Optional(Type.String()),
})
export type CreatePublishRequestBody = Static<typeof CreatePublishRequestBody>

export const ReviewPublishRequestBody = Type.Object({
    approved: Type.Boolean(),
})
export type ReviewPublishRequestBody = Static<typeof ReviewPublishRequestBody>

// ─── Dispatch Target ────────────────────────────────────────────────

export enum DispatchTarget {
    SAAS = 'saas',
    DESKTOP = 'desktop',
    WORKSPACE = 'workspace',
}
