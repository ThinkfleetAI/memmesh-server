/**
 * Public-API request / response DTOs for the `/v1/engage/*` endpoints.
 *
 * **API key management moved to the unified `ApiKey` type** in
 * `@activepieces/shared/api-key`. The engage scopes live there now too
 * (as `ApiKeyScope.CONTACTS_WRITE`, etc.). This file keeps only the
 * request/response shapes for the public engage endpoints.
 */

import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'
import { ApId } from '../common/id-generator'

export const EngageUpsertContactRequest = Type.Object({
    externalId: Type.String({ minLength: 1, maxLength: 256 }),
    phone: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    name: Type.Optional(Type.String()),
    locationId: Type.Optional(Type.Union([ApId, Type.Null()])),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    tags: Type.Optional(Type.Array(Type.String())),
})
export type EngageUpsertContactRequest = Static<typeof EngageUpsertContactRequest>

export const EngageContactResponse = Type.Object({
    id: ApId,
    externalId: Type.String(),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    name: Nullable(Type.String()),
    locationId: Nullable(ApId),
    metadata: Type.Record(Type.String(), Type.Unknown()),
    tags: Type.Array(Type.String()),
    created: Type.String(),
    updated: Type.String(),
})
export type EngageContactResponse = Static<typeof EngageContactResponse>

export const EngageIngestEvent = Type.Object({
    contactExternalId: Type.String({ minLength: 1, maxLength: 256 }),
    eventType: Type.String({ minLength: 1, maxLength: 64 }),
    occurredAt: Type.Optional(Type.String()),
    properties: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    locationId: Type.Optional(Type.Union([ApId, Type.Null()])),
})
export type EngageIngestEvent = Static<typeof EngageIngestEvent>

export const EngageIngestEventsRequest = Type.Object({
    events: Type.Array(EngageIngestEvent, { minItems: 1, maxItems: 500 }),
})
export type EngageIngestEventsRequest = Static<typeof EngageIngestEventsRequest>

export const EngageIngestEventsResponse = Type.Object({
    accepted: Type.Number(),
    rejected: Type.Number(),
    errors: Type.Array(Type.Object({
        index: Type.Number(),
        reason: Type.String(),
    })),
})
export type EngageIngestEventsResponse = Static<typeof EngageIngestEventsResponse>
