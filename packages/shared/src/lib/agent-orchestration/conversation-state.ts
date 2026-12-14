import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Per-conversation orchestration state. Postgres-backed port of Intervo's
 * services/ConversationState.js (which lived in an in-memory Map keyed
 * by conversationId). The state advances during a call:
 *
 *   - phase: lifecycle marker (start → active → closing → done)
 *   - currentStageKey: which agent_stage the analyzer last chose
 *   - currentNodeId: when canvas-driven, which workflow node is active
 *   - entitiesCollected / entitiesRequired: drives "missing entities"
 *     prompts (e.g. agent must collect callerName + appointmentDate)
 *   - goalProgress / goalStatus: tracks the chatbot's single goal
 *
 * Separate row from chatbot_conversation so high-frequency updates don't
 * rewrite the messages jsonb on every turn.
 */
export enum ConversationPhase {
    START = 'start',
    ACTIVE = 'active',
    CLOSING = 'closing',
    DONE = 'done',
}

export enum ConversationGoalStatus {
    IN_PROGRESS = 'in_progress',
    SUCCESS = 'success',
    PARTIAL = 'partial',
    FAILED = 'failed',
}

export const ConversationState = Type.Object({
    ...BaseModelSchema,
    conversationId: ApId,
    chatbotId: ApId,
    projectId: ApId,
    currentStageId: Nullable(ApId),
    currentStageKey: Nullable(Type.String({ maxLength: 32 })),
    currentNodeId: Nullable(Type.String({ maxLength: 64 })),
    phase: Type.Enum(ConversationPhase),
    entitiesCollected: Type.Record(Type.String(), Type.Unknown()),
    entitiesRequired: Type.Record(Type.String(), Type.Unknown()),
    goalProgress: Nullable(Type.Record(Type.String(), Type.Unknown())),
    goalStatus: Type.Enum(ConversationGoalStatus),
    lastTurnAt: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ConversationState = Static<typeof ConversationState>
