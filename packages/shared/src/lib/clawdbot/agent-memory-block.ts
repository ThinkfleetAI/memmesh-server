import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { MemoryScope } from './clawdbot-memory-item'

// ─── Memory Block ────────────────────────────────────────────────────
//
// A memory block is a labeled, sized, in-context scratchpad that the
// agent reads from its system prompt and writes to via tools. Distinct
// from `ClawdbotMemoryItem` (extracted facts) — blocks are curated
// state, items are derived knowledge.
//
// Common labels: `persona`, `current_task`, `user_facts`,
// `location_facts`, `recent_decisions`. The label set is open — agents
// or admins can introduce new ones.

export const AgentMemoryBlock = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: Nullable(Type.String()),
    locationId: Nullable(Type.String()),
    chatbotId: Nullable(Type.String()),
    chatIdentityId: Nullable(Type.String()),
    sessionKey: Nullable(Type.String()),
    scope: Type.Enum(MemoryScope),
    label: Type.String(),
    value: Type.String(),
    sizeLimitTokens: Type.Number(),
    importance: Type.Number(),
    lastEditedBy: Nullable(Type.String()),
    lastEditedAt: Nullable(Type.String()),
    version: Type.Number(),
})
export type AgentMemoryBlock = Static<typeof AgentMemoryBlock>

// ─── Request DTOs ────────────────────────────────────────────────────

const ScopeCoords = {
    scope: Type.Optional(Type.Enum(MemoryScope)),
    locationId: Type.Optional(Type.String()),
    chatbotId: Type.Optional(Type.String()),
    chatIdentityId: Type.Optional(Type.String()),
    sessionKey: Type.Optional(Type.String()),
}

export const SetMemoryBlockRequest = Type.Object({
    ...ScopeCoords,
    label: Type.String({ minLength: 1, maxLength: 128 }),
    value: Type.String(),
    sizeLimitTokens: Type.Optional(Type.Number({ minimum: 100, maximum: 50000, default: 1000 })),
    importance: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
})
export type SetMemoryBlockRequest = Static<typeof SetMemoryBlockRequest>

export const AppendMemoryBlockRequest = Type.Object({
    ...ScopeCoords,
    label: Type.String({ minLength: 1, maxLength: 128 }),
    content: Type.String(),
    separator: Type.Optional(Type.String()),
})
export type AppendMemoryBlockRequest = Static<typeof AppendMemoryBlockRequest>

export const GetMemoryBlockRequest = Type.Object({
    ...ScopeCoords,
    label: Type.String(),
})
export type GetMemoryBlockRequest = Static<typeof GetMemoryBlockRequest>

export const ListMemoryBlocksRequest = Type.Object({
    ...ScopeCoords,
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100, default: 50 })),
})
export type ListMemoryBlocksRequest = Static<typeof ListMemoryBlocksRequest>
