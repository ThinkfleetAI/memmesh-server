import { Static, Type } from '@sinclair/typebox'
import { Nullable, NullableEnum } from '../common'

export enum CalendarIntegrationProvider {
    GOOGLE = 'google',
    MICROSOFT = 'microsoft',
}

/**
 * Conventional externalId used when a the platform tenant connects a calendar
 * for the AI receptionist. A project has at most one of these — same
 * `externalId` upsert semantics the rest of the platform uses for connections.
 *
 * If a tenant wants multiple calendars (e.g. per-agent), that's a follow-up;
 * v1 ships with one shared "receptionist calendar" per project.
 */
export const RECEPTIONIST_CALENDAR_EXTERNAL_ID = 'growth_receptionist_calendar'

/**
 * Piece names we accept as calendar providers for the receptionist. These are
 * existing platform pieces — we don't own a new OAuth flow, we lean on the
 * standard app_connection infrastructure.
 */
export const CALENDAR_PIECE_NAMES: Record<CalendarIntegrationProvider, string> = {
    [CalendarIntegrationProvider.GOOGLE]: '@activepieces/piece-google-calendar',
    [CalendarIntegrationProvider.MICROSOFT]: '@activepieces/piece-microsoft-outlook-calendar',
}

export const CalendarIntegrationStatus = Type.Object({
    connected: Type.Boolean(),
    provider: NullableEnum(Type.Enum(CalendarIntegrationProvider)),
    connectionId: Nullable(Type.String()),
    displayName: Nullable(Type.String()),
    externalId: Type.String(),
})
export type CalendarIntegrationStatus = Static<typeof CalendarIntegrationStatus>
