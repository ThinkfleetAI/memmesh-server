import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { FloByteEventName } from '../audit-event'

export enum FloByteEventDestinationScope {
    PLATFORM = 'PLATFORM',
    PROJECT = 'PROJECT',
}

export const FloByteEventDestination = Type.Object({
    ...BaseModelSchema,
    platformId: Type.String(),
    projectId: Type.Optional(Type.String()),
    scope: Type.Enum(FloByteEventDestinationScope),
    events: Type.Array(Type.Enum(FloByteEventName)),
    url: Type.String({ format: 'uri' }),
})

export type FloByteEventDestination = Static<typeof FloByteEventDestination>

export const CreateFloByteEventDestinationRequest = Type.Object({
    url: Type.String({ format: 'uri' }),
    events: Type.Array(Type.Enum(FloByteEventName)),
})

export type CreateFloByteEventDestinationRequest = Static<typeof CreateFloByteEventDestinationRequest>

export const UpdateFloByteEventDestinationRequest = Type.Partial(CreateFloByteEventDestinationRequest)

export type UpdateFloByteEventDestinationRequest = Static<typeof UpdateFloByteEventDestinationRequest>

export const ListFloByteEventDestinationsRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
})

export type ListFloByteEventDestinationsRequest = Static<typeof ListFloByteEventDestinationsRequest>

export const TestFloByteEventDestinationRequest = Type.Object({
    url: Type.String({ format: 'uri' }),
})

export type TestFloByteEventDestinationRequest = Static<typeof TestFloByteEventDestinationRequest>
