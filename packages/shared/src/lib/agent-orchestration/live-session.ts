import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { VoiceCallTurn } from '../telephony/voice-call'

/**
 * Snapshot of an active conversation for the Live Sessions monitor.
 * Joins conversation_state, chatbot, and the latest voice_call so the
 * frontend can render a single row without three round-trips per call.
 */
export const LiveSession = Type.Object({
    conversationId: ApId,
    chatbotId: ApId,
    chatbotName: Type.String(),
    projectId: ApId,
    phase: Type.String(),
    currentStageKey: Nullable(Type.String()),
    currentNodeId: Nullable(Type.String()),
    lastTurnAt: Nullable(Type.String()),
    started: Type.String(),
    voiceCallId: Nullable(ApId),
    twilioCallSid: Nullable(Type.String()),
    direction: Nullable(Type.String()),
    fromNumber: Nullable(Type.String()),
    toNumber: Nullable(Type.String()),
    status: Nullable(Type.String()),
    startedAt: Nullable(Type.String()),
    durationSeconds: Nullable(Type.Number()),
    recentTurns: Type.Array(VoiceCallTurn),
})
export type LiveSession = Static<typeof LiveSession>
