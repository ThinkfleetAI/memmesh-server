import { Type, Static } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum KeyAlgorithm {
    RSA = 'RSA',
}

export type SigningKeyId = ApId

export const SigningKey = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    displayName: Type.String(),
    publicKey: Type.String(),
    algorithm: Type.Enum(KeyAlgorithm),
})
export type SigningKey = Static<typeof SigningKey>

export const AddSigningKeyRequestBody = Type.Object({
    displayName: Type.String(),
})
export type AddSigningKeyRequestBody = Static<typeof AddSigningKeyRequestBody>

export const AddSigningKeyResponse = Type.Composite([
    SigningKey,
    Type.Object({ privateKey: Type.String() }),
])
export type AddSigningKeyResponse = Static<typeof AddSigningKeyResponse>
