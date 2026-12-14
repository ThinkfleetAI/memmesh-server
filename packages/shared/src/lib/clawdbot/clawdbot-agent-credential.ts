import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export const ClawdbotAgentCredential = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    credentialType: Type.String(),
    encryptedValue: Type.String(),
    lastRotated: Nullable(Type.String()),
    expiresAt: Nullable(Type.String()),
})
export type ClawdbotAgentCredential = Static<typeof ClawdbotAgentCredential>

export const CreateAgentCredentialRequest = Type.Object({
    credentialType: Type.String({ minLength: 1 }),
    value: Type.String({ minLength: 1 }),
    expiresAt: Type.Optional(Type.String()),
})
export type CreateAgentCredentialRequest = Static<typeof CreateAgentCredentialRequest>

export const UpdateAgentCredentialRequest = Type.Object({
    value: Type.Optional(Type.String({ minLength: 1 })),
    expiresAt: Type.Optional(Nullable(Type.String())),
})
export type UpdateAgentCredentialRequest = Static<typeof UpdateAgentCredentialRequest>
