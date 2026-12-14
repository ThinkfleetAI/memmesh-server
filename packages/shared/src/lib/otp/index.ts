import { Type, Static } from '@sinclair/typebox'
import { ApId } from '../common/id-generator'

export enum OtpType {
    EMAIL_VERIFICATION = 'EMAIL_VERIFICATION',
    PASSWORD_RESET = 'PASSWORD_RESET',
}

export enum OtpState {
    PENDING = 'PENDING',
    CONFIRMED = 'CONFIRMED',
}

export const OtpModel = Type.Object({
    id: Type.String(),
    created: Type.String(),
    updated: Type.String(),
    type: Type.Enum(OtpType),
    identityId: Type.String(),
    value: Type.String(),
    state: Type.Enum(OtpState),
})
export type OtpModel = Static<typeof OtpModel>

export const CreateOtpRequestBody = Type.Object({
    email: Type.String(),
    type: Type.Enum(OtpType),
})
export type CreateOtpRequestBody = Static<typeof CreateOtpRequestBody>

export const VerifyEmailRequestBody = Type.Object({
    identityId: ApId,
    otp: Type.String(),
})
export type VerifyEmailRequestBody = Static<typeof VerifyEmailRequestBody>

export const ResetPasswordRequestBody = Type.Object({
    identityId: ApId,
    otp: Type.String(),
    newPassword: Type.String(),
})
export type ResetPasswordRequestBody = Static<typeof ResetPasswordRequestBody>
