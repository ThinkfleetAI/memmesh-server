import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum MeetingStatus {
    SCHEDULED = 'SCHEDULED',
    BOT_JOINING = 'BOT_JOINING',
    IN_PROGRESS = 'IN_PROGRESS',
    TRANSCRIBING = 'TRANSCRIBING',
    PROCESSING = 'PROCESSING',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
    CANCELLED = 'CANCELLED',
}

export enum MeetingPlatform {
    ZOOM = 'zoom',
    GOOGLE_MEET = 'google_meet',
    MICROSOFT_TEAMS = 'microsoft_teams',
}

export const MeetingActionItem = Type.Object({
    id: Type.String(),
    description: Type.String(),
    assignee: Type.Optional(Type.String()),
    dueDate: Type.Optional(Type.String()),
    dispatchedAgentId: Type.Optional(Nullable(Type.String())),
    dispatchedSessionId: Type.Optional(Nullable(Type.String())),
    status: Type.Union([
        Type.Literal('pending'),
        Type.Literal('dispatched'),
        Type.Literal('completed'),
    ]),
})
export type MeetingActionItem = Static<typeof MeetingActionItem>

export const MeetingParticipant = Type.Object({
    name: Type.String(),
    email: Type.Optional(Type.String()),
    speakingDurationMs: Type.Optional(Type.Number()),
})
export type MeetingParticipant = Static<typeof MeetingParticipant>

export const Meeting = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    platformId: Type.String(),
    title: Type.String(),
    meetingUrl: Nullable(Type.String()),
    meetingPlatform: Type.Optional(Type.Enum(MeetingPlatform)),
    scheduledStart: Nullable(Type.String()),
    scheduledEnd: Nullable(Type.String()),
    actualStart: Nullable(Type.String()),
    actualEnd: Nullable(Type.String()),
    status: Type.Enum(MeetingStatus),
    recallBotId: Nullable(Type.String()),
    recallConnectionId: Nullable(Type.String()),
    transcriptRaw: Nullable(Type.String()),
    summary: Nullable(Type.String()),
    actionItems: Type.Optional(Type.Array(MeetingActionItem)),
    participants: Type.Optional(Type.Array(MeetingParticipant)),
    knowledgeBaseDocumentId: Nullable(Type.String()),
    calendarEventId: Nullable(Type.String()),
    calendarPieceName: Nullable(Type.String()),
    durationMinutes: Nullable(Type.Number()),
    metadata: Nullable(Type.Unknown()),
})
export type Meeting = Static<typeof Meeting>

export const CreateMeetingRequest = Type.Object({
    title: Type.String({ minLength: 1 }),
    meetingUrl: Type.String({ minLength: 1 }),
    meetingPlatform: Type.Optional(Type.Enum(MeetingPlatform)),
    scheduledStart: Type.Optional(Type.String()),
    scheduledEnd: Type.Optional(Type.String()),
    recallConnectionId: Type.Optional(Type.String()),
})
export type CreateMeetingRequest = Static<typeof CreateMeetingRequest>

export const UpdateMeetingRequest = Type.Partial(Type.Object({
    title: Type.String(),
    status: Type.Enum(MeetingStatus),
    meetingUrl: Type.String(),
    scheduledStart: Type.String(),
    scheduledEnd: Type.String(),
}))
export type UpdateMeetingRequest = Static<typeof UpdateMeetingRequest>

export const ListMeetingsRequest = Type.Object({
    status: Type.Optional(Type.Enum(MeetingStatus)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    cursor: Type.Optional(Type.String()),
})
export type ListMeetingsRequest = Static<typeof ListMeetingsRequest>
