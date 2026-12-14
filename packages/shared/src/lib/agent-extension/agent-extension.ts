import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum AgentExtensionHookPoint {
    BEFORE_TOOL_SELECTION = 'before_tool_selection',
    AFTER_TOOL_SELECTION = 'after_tool_selection',
    BEFORE_SYSTEM_PROMPT = 'before_system_prompt',
    AFTER_SYSTEM_PROMPT = 'after_system_prompt',
    BEFORE_TOOL_EXECUTION = 'before_tool_execution',
    AFTER_TOOL_EXECUTION = 'after_tool_execution',
    BEFORE_RESPONSE = 'before_response',
    AFTER_RESPONSE = 'after_response',
    BEFORE_MEMORY_EXTRACTION = 'before_memory_extraction',
    ON_ERROR = 'on_error',
}

export enum AgentExtensionCategory {
    MEMORY = 'MEMORY',
    PROMPT = 'PROMPT',
    TOOLS = 'TOOLS',
    OBSERVABILITY = 'OBSERVABILITY',
    SECURITY = 'SECURITY',
    PERFORMANCE = 'PERFORMANCE',
    INTEGRATION = 'INTEGRATION',
}

export enum AgentExtensionStatus {
    ACTIVE = 'ACTIVE',
    DISABLED = 'DISABLED',
}

export const AgentExtensionDefinition = Type.Object({
    ...BaseModelSchema,
    name: Type.String(),
    displayName: Type.String(),
    description: Type.String(),
    version: Type.String(),
    authors: Type.Array(Type.String()),
    logoUrl: Nullable(Type.String()),
    category: Type.Enum(AgentExtensionCategory),
    hooks: Type.Array(Type.Enum(AgentExtensionHookPoint)),
    configSchema: Nullable(Type.Unknown()),
    platformId: Nullable(ApId),
    projectUsage: Type.Number({ default: 0 }),
    isBuiltIn: Type.Boolean({ default: false }),
    packageType: Type.String(),
    archiveId: Nullable(ApId),
})
export type AgentExtensionDefinition = Static<typeof AgentExtensionDefinition>

export const AgentExtensionInstall = Type.Object({
    ...BaseModelSchema,
    extensionId: ApId,
    chatbotId: ApId,
    projectId: ApId,
    status: Type.Enum(AgentExtensionStatus),
    config: Nullable(Type.Unknown()),
    priority: Type.Number({ default: 100 }),
})
export type AgentExtensionInstall = Static<typeof AgentExtensionInstall>

export const ListExtensionsRequest = Type.Object({
    category: Type.Optional(Type.Enum(AgentExtensionCategory)),
    search: Type.Optional(Type.String()),
    sort: Type.Optional(Type.Union([
        Type.Literal('popularity'),
        Type.Literal('name'),
        Type.Literal('created'),
    ])),
})
export type ListExtensionsRequest = Static<typeof ListExtensionsRequest>

export const InstallExtensionRequest = Type.Object({
    extensionId: ApId,
    config: Type.Optional(Type.Unknown()),
    priority: Type.Optional(Type.Number({ minimum: 0, maximum: 1000 })),
})
export type InstallExtensionRequest = Static<typeof InstallExtensionRequest>

export const UpdateExtensionInstallRequest = Type.Partial(Type.Object({
    config: Type.Unknown(),
    status: Type.Enum(AgentExtensionStatus),
    priority: Type.Number({ minimum: 0, maximum: 1000 }),
}))
export type UpdateExtensionInstallRequest = Static<typeof UpdateExtensionInstallRequest>
