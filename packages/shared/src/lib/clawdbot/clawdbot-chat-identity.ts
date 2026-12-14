import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export const ClawdbotChatIdentity = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    displayName: Nullable(Type.String()),
    userId: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
})
export type ClawdbotChatIdentity = Static<typeof ClawdbotChatIdentity>

export const ClawdbotChatIdentityLink = Type.Object({
    ...BaseModelSchema,
    chatIdentityId: ApId,
    channelType: Type.String(),
    platformUserId: Type.String(),
    displayName: Nullable(Type.String()),
})
export type ClawdbotChatIdentityLink = Static<typeof ClawdbotChatIdentityLink>

export const CreateChatIdentityRequest = Type.Object({
    displayName: Type.Optional(Type.String()),
    userId: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
})
export type CreateChatIdentityRequest = Static<typeof CreateChatIdentityRequest>

export const LinkChatIdentityRequest = Type.Object({
    channelType: Type.String({ minLength: 1 }),
    platformUserId: Type.String({ minLength: 1 }),
    displayName: Type.Optional(Type.String()),
})
export type LinkChatIdentityRequest = Static<typeof LinkChatIdentityRequest>
