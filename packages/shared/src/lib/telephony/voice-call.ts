import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum VoiceCallDirection {
    INBOUND = 'inbound',
    OUTBOUND = 'outbound',
}

export enum VoiceCallStatus {
    QUEUED = 'queued',
    RINGING = 'ringing',
    IN_PROGRESS = 'in-progress',
    COMPLETED = 'completed',
    FAILED = 'failed',
    BUSY = 'busy',
    NO_ANSWER = 'no-answer',
    CANCELED = 'canceled',
}

export enum VoiceCallTurnRole {
    USER = 'user',
    ASSISTANT = 'assistant',
    SYSTEM = 'system',
}

export const VoiceCallTurn = Type.Object({
    role: Type.Enum(VoiceCallTurnRole),
    text: Type.String(),
    ts: Type.Number(),
})
export type VoiceCallTurn = Static<typeof VoiceCallTurn>

export const VoiceCall = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    chatbotId: ApId,
    direction: Type.Enum(VoiceCallDirection),
    fromNumber: Type.String(),
    toNumber: Type.String(),
    twilioCallSid: Nullable(Type.String()),
    status: Type.Enum(VoiceCallStatus),
    startedAt: Nullable(Type.String()),
    answeredAt: Nullable(Type.String()),
    endedAt: Nullable(Type.String()),
    durationSeconds: Nullable(Type.Number()),
    recordingUrl: Nullable(Type.String()),
    transcript: Nullable(Type.String()),
    turns: Type.Array(VoiceCallTurn),
    errorReason: Nullable(Type.String()),
    context: Nullable(Type.Record(Type.String(), Type.Unknown())),
    summaryConversationPoints: Nullable(Type.Array(Type.String())),
    summaryNextSteps: Nullable(Type.Array(Type.String())),
})
export type VoiceCall = Static<typeof VoiceCall>

export const InitiateOutboundCallRequest = Type.Object({
    chatbotId: ApId,
    toNumber: Type.String({ minLength: 1 }),
    fromNumber: Type.Optional(Type.String()),
    context: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type InitiateOutboundCallRequest = Static<typeof InitiateOutboundCallRequest>
