import { Type, Static } from '@sinclair/typebox'
import { BaseModelSchema } from '../common'
import { ApId } from '../common/id-generator'

export enum AlertChannel {
    EMAIL = 'EMAIL',
}

export const Alert = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    channel: Type.Enum(AlertChannel),
    receiver: Type.String(),
})
export type Alert = Static<typeof Alert>
