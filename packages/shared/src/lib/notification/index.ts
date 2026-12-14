import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

export enum NotificationType {
    AGENT_COMPLETED = 'AGENT_COMPLETED',
    AGENT_NEEDS_INPUT = 'AGENT_NEEDS_INPUT',
    AGENT_FAILED = 'AGENT_FAILED',
    FLOW_RUN_FAILED = 'FLOW_RUN_FAILED',
    FLOW_RUN_COMPLETED = 'FLOW_RUN_COMPLETED',
    CREW_COMPLETED = 'CREW_COMPLETED',
    CREW_FAILED = 'CREW_FAILED',
    MENTION = 'MENTION',
    SYSTEM = 'SYSTEM',
    /**
     * Customer submitted a 1–3★ rating + feedback on a review-request
     * landing page. Fires to the project owner so the service-recovery
     * window doesn't get missed. Defaults to in-app + push + email
     * channels — high urgency, operator likely wants all three.
     */
    LOW_STAR_REVIEW_FEEDBACK = 'LOW_STAR_REVIEW_FEEDBACK',
}

export enum NotificationChannel {
    IN_APP = 'IN_APP',
    PUSH = 'PUSH',
    EMAIL = 'EMAIL',
}

export const Notification = Type.Object({
    ...BaseModelSchema,
    userId: Type.String(),
    projectId: Type.String(),
    type: Type.Enum(NotificationType),
    title: Type.String(),
    body: Type.String(),
    /** Deep link path within the app (e.g. /tasks/agentId/sessionId) */
    linkUrl: Nullable(Type.String()),
    /** Metadata for rendering (icon, agentName, etc.) */
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    read: Type.Boolean(),
    dismissed: Type.Boolean(),
})
export type Notification = Static<typeof Notification>

export const NotificationPreferences = Type.Object({
    ...BaseModelSchema,
    userId: Type.String(),
    /** Per-type channel toggles — e.g. { AGENT_COMPLETED: { IN_APP: true, PUSH: true, EMAIL: false } } */
    channels: Type.Record(
        Type.Enum(NotificationType),
        Type.Record(Type.Enum(NotificationChannel), Type.Boolean()),
    ),
    /** Global mute — overrides all channels */
    muteAll: Type.Boolean(),
})
export type NotificationPreferences = Static<typeof NotificationPreferences>

// ── Request / Response DTOs ──────────────────────────────────────────

export const ListNotificationsRequest = Type.Object({
    projectId: Type.String(),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    cursor: Type.Optional(Type.String()),
    unreadOnly: Type.Optional(Type.Boolean()),
})
export type ListNotificationsRequest = Static<typeof ListNotificationsRequest>

export const MarkNotificationReadRequest = Type.Object({
    projectId: Type.String(),
    notificationId: Type.String(),
})
export type MarkNotificationReadRequest = Static<typeof MarkNotificationReadRequest>

export const MarkAllNotificationsReadRequest = Type.Object({
    projectId: Type.String(),
})
export type MarkAllNotificationsReadRequest = Static<typeof MarkAllNotificationsReadRequest>

export const UpdateNotificationPreferencesRequest = Type.Object({
    channels: Type.Optional(Type.Record(
        Type.Enum(NotificationType),
        Type.Record(Type.Enum(NotificationChannel), Type.Boolean()),
    )),
    muteAll: Type.Optional(Type.Boolean()),
})
export type UpdateNotificationPreferencesRequest = Static<typeof UpdateNotificationPreferencesRequest>

export const UnreadNotificationCountResponse = Type.Object({
    count: Type.Number(),
})
export type UnreadNotificationCountResponse = Static<typeof UnreadNotificationCountResponse>

// ── WebSocket payload ────────────────────────────────────────────────

export const NotificationEvent = Type.Object({
    notification: Notification,
})
export type NotificationEvent = Static<typeof NotificationEvent>

// ── Create notification (internal, not exposed via API) ──────────────

export type CreateNotificationParams = {
    userId: string
    projectId: string
    type: NotificationType
    title: string
    body: string
    linkUrl?: string | null
    metadata?: Record<string, unknown>
}
