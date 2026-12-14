import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, DiscriminatedUnion } from '../common/base-model'
import { ApplicationEventName } from '../application-event'

export enum EventDestinationScope {
    PLATFORM = 'PLATFORM',
    PROJECT = 'PROJECT',
}

const EventDestinationBase = {
    ...BaseModelSchema,
    platformId: Type.String(),
    events: Type.Array(Type.Enum(ApplicationEventName)),
    url: Type.String({ format: 'uri' }),
}

const EventDestinationProjectScope = Type.Object({
    ...EventDestinationBase,
    scope: Type.Literal(EventDestinationScope.PROJECT),
    projectId: Type.String(),
})

export const EventDestinationPlatformScope = Type.Object({
    ...EventDestinationBase,
    scope: Type.Literal(EventDestinationScope.PLATFORM),
})

export const EventDestination = DiscriminatedUnion('scope', [
    EventDestinationPlatformScope,
    EventDestinationProjectScope,
])
export type EventDestination = Static<typeof EventDestination>

export const ListPlatformEventDestinationsRequestBody = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
})
export type ListPlatformEventDestinationsRequestBody = Static<typeof ListPlatformEventDestinationsRequestBody>

export const CreatePlatformEventDestinationRequestBody = Type.Object({
    events: Type.Array(Type.Enum(ApplicationEventName)),
    url: Type.String({ format: 'uri' }),
})
export type CreatePlatformEventDestinationRequestBody = Static<typeof CreatePlatformEventDestinationRequestBody>

export const UpdatePlatformEventDestinationRequestBody = CreatePlatformEventDestinationRequestBody
export type UpdatePlatformEventDestinationRequestBody = Static<typeof UpdatePlatformEventDestinationRequestBody>

export const TestPlatformEventDestinationRequestBody = Type.Object({
    url: Type.String({ format: 'uri' }),
})
export type TestPlatformEventDestinationRequestBody = Static<typeof TestPlatformEventDestinationRequestBody>
