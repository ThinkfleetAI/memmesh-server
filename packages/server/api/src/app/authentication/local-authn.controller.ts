import { securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    AuthenticationResponse,
    ErrorCode,
    isNil,
    ResetPasswordRequestBody,
    VerifyEmailRequestBody,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { userIdentityService } from './user-identity/user-identity-service'
import { otpService } from './otp-service'
import { userService } from '../user/user-service'
import { authenticationUtils } from './authentication-utils'

export const localAuthnController: FastifyPluginAsyncTypebox = async (app) => {

    app.post('/verify-email', {
        config: {
            security: securityAccess.public(),
        },
        schema: {
            body: VerifyEmailRequestBody,
        },
    }, async (request, reply) => {
        const { otp, identityId } = request.body

        const identity = await userIdentityService(request.log).getBasicIdentity(identityId)
        if (isNil(identity)) {
            return reply.status(StatusCodes.GONE).send({
                message: 'Identity not found or verification link has expired.',
            })
        }

        if (!identity.verified) {
            // Confirm OTP (returns false if OTP service is no-op)
            const confirmed = await otpService(request.log).confirm({
                identityId,
                otp,
                type: 'EMAIL_VERIFICATION',
            })

            // For Flobyte/Community where OTP service is a no-op, auto-verify
            if (!confirmed) {
                await userIdentityService(request.log).verifyIfNotAlready(identityId)
            }
        }

        // Find the user associated with this identity and return an auth token
        const user = await userService.getOneByIdentityIdOnly({ identityId })
        if (isNil(user)) {
            // Identity exists but no user yet — return basic info (shouldn't happen normally)
            return reply.status(StatusCodes.GONE).send({
                message: 'User account not found. Please sign up again.',
            })
        }

        const response: AuthenticationResponse = await authenticationUtils.getProjectAndToken({
            userId: user.id,
            platformId: user.platformId!,
            projectId: null,
        })

        return response
    })

    app.post('/reset-password', {
        config: {
            security: securityAccess.public(),
        },
        schema: {
            body: ResetPasswordRequestBody,
        },
    }, async (request, reply) => {
        const { otp, identityId, newPassword } = request.body

        const identity = await userIdentityService(request.log).getBasicIdentity(identityId)
        if (isNil(identity)) {
            return reply.status(StatusCodes.GONE).send({
                message: 'Identity not found or reset link has expired.',
            })
        }

        const confirmed = await otpService(request.log).confirm({
            identityId,
            otp,
            type: 'PASSWORD_RESET',
        })

        if (!confirmed) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'Invalid or expired reset code.' },
            })
        }

        await userIdentityService(request.log).updatePassword({
            id: identityId,
            newPassword,
        })

        return { success: true }
    })
}
