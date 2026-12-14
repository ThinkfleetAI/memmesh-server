import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * The visual workflow that drives an agent down a specific path through
 * a call. Mirrors Intervo's `orchestrationFlow` (nodes + edges) but
 * stored Postgres-side as JSONB so the canvas writes are atomic.
 *
 * Node `type` is intentionally a free-form string — Intervo uses "agent"
 * / "customNode" / dynamic settings.type, and we want the same room to
 * grow without schema migrations every time we add a node kind.
 *
 * One workflow per chatbot for now; multi-version + drafts can come
 * later if/when we need them.
 */

export const AgentWorkflowNode = Type.Object({
    id: Type.String({ minLength: 1, maxLength: 64 }),
    type: Type.String({ minLength: 1, maxLength: 32 }),
    position: Type.Object({
        x: Type.Number(),
        y: Type.Number(),
    }),
    sourcePosition: Nullable(Type.String({ maxLength: 16 })),
    targetPosition: Nullable(Type.String({ maxLength: 16 })),
    data: Type.Object({
        label: Type.String({ maxLength: 256 }),
        stageKey: Nullable(Type.String({ maxLength: 32 })),
        instruction: Nullable(Type.String()),
        toolNames: Nullable(Type.Array(Type.String())),
        settings: Nullable(Type.Record(Type.String(), Type.Unknown())),
    }),
    className: Nullable(Type.String({ maxLength: 64 })),
})
export type AgentWorkflowNode = Static<typeof AgentWorkflowNode>

export const AgentWorkflowEdge = Type.Object({
    id: Type.String({ minLength: 1, maxLength: 64 }),
    source: Type.String({ minLength: 1, maxLength: 64 }),
    target: Type.String({ minLength: 1, maxLength: 64 }),
    sourceHandle: Nullable(Type.String({ maxLength: 64 })),
    targetHandle: Nullable(Type.String({ maxLength: 64 })),
    animated: Nullable(Type.Boolean()),
    label: Nullable(Type.String({ maxLength: 128 })),
    data: Nullable(Type.Object({
        conditions: Nullable(Type.Array(Type.Object({
            field: Type.String({ maxLength: 128 }),
            operator: Type.String({ maxLength: 16 }),
            value: Type.Unknown(),
        }))),
    })),
})
export type AgentWorkflowEdge = Static<typeof AgentWorkflowEdge>

export const AgentWorkflow = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    chatbotId: ApId,
    name: Type.String({ minLength: 1, maxLength: 128 }),
    isActive: Type.Boolean(),
    nodes: Type.Array(AgentWorkflowNode),
    edges: Type.Array(AgentWorkflowEdge),
})
export type AgentWorkflow = Static<typeof AgentWorkflow>

export const UpsertAgentWorkflowRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    isActive: Type.Optional(Type.Boolean()),
    nodes: Type.Array(AgentWorkflowNode),
    edges: Type.Array(AgentWorkflowEdge),
})
export type UpsertAgentWorkflowRequest = Static<typeof UpsertAgentWorkflowRequest>
