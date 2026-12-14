import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common'

export enum WaitlistSignupStatus {
    PENDING = 'pending',
    INVITED = 'invited',
    JOINED = 'joined',
}

export const WaitlistSignup = Type.Object({
    ...BaseModelSchema,
    email: Type.String(),
    status: Type.Enum(WaitlistSignupStatus),
    source: Type.String(),
    invitedAt: Type.Optional(Type.String()),
    platformId: Type.String(),
})

export type WaitlistSignup = Static<typeof WaitlistSignup>

export const CreateWaitlistSignupRequest = Type.Object({
    email: Type.String({ format: 'email' }),
    source: Type.Optional(Type.String()),
})

export type CreateWaitlistSignupRequest = Static<typeof CreateWaitlistSignupRequest>

export const UpdateWaitlistSignupRequest = Type.Object({
    status: Type.Optional(Type.Enum(WaitlistSignupStatus)),
})

export type UpdateWaitlistSignupRequest = Static<typeof UpdateWaitlistSignupRequest>

export const ListWaitlistSignupsRequest = Type.Object({
    status: Type.Optional(Type.Enum(WaitlistSignupStatus)),
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
})

export type ListWaitlistSignupsRequest = Static<typeof ListWaitlistSignupsRequest>

export const SendWaitlistInviteRequest = Type.Object({
    signupId: Type.String(),
})

export type SendWaitlistInviteRequest = Static<typeof SendWaitlistInviteRequest>
