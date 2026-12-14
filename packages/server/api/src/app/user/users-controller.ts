import { securityAccess } from '@activepieces/server-shared'
import {
    AP_MAXIMUM_PROFILE_PICTURE_SIZE,
    ApId,
    ApMultipartFile,
    FileType,
    isNil,
    PrincipalType,
    PROFILE_PICTURE_ALLOWED_TYPES,
    UpdateMeResponse,
    UserWithBadges,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import dayjs from 'dayjs'
import { StatusCodes } from 'http-status-codes'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { fileService } from '../file/file.service'
import { projectRepo } from '../project/project-service'
import { userService, userRepo } from './user-service'

export const usersController: FastifyPluginAsyncTypebox = async (app) => {
    // GET /v1/users/me — returns the currently signed-in user.
    //
    // Why this exists separately from GET /:id:
    // - The the platform and Shield frontends rely on the HttpOnly session
    //   cookie (no JWT in localStorage) and need a single endpoint to
    //   bootstrap the session on every page load. The generic /:id route
    //   validates `id` against a 21-char ApId pattern, so `/v1/users/me`
    //   (literal "me") was falling through to that route and returning 400
    //   — landing fresh sign-ins in an auth redirect loop.
    // - Declared BEFORE /:id so the literal string route wins the match.
    app.get('/me', GetMeRequest, async (req) => {
        const platformId = req.principal.platform.id
        const user = await userService.getOneByIdAndPlatformIdOrThrow({
            id: req.principal.id,
            platformId,
        })
        // USER principals don't carry projectId on the JWT — only ENGINE
        // and SHIELD_DEVELOPER principals do. The whole users-controller
        // uses publicPlatform([USER]) which widens the principal type to
        // USER | ENGINE | SERVICE, and SERVICE has no projectId either.
        // So req.principal.projectId isn't typed and wouldn't be set on a
        // user JWT anyway. Instead, resolve the user's owned project via
        // projectRepo — every user has at least one from the signup flow
        // (createUserAndProject in authentication.service). Ordered by
        // created ASC for determinism when a user owns multiple.
        const project = await projectRepo().findOne({
            where: { ownerId: user.id, platformId },
            order: { created: 'ASC' },
        })
        return {
            id: user.id,
            email: user.email,
            firstName: user.firstName ?? undefined,
            lastName: user.lastName ?? undefined,
            platformId,
            projectId: project?.id ?? '',
        }
    })

    app.get('/:id', GetUserByIdRequest, async (req): Promise<UserWithBadges> => {
        const userId = req.params.id
        const platformId = req.principal.platform.id
        return userService.getOneByIdAndPlatformIdOrThrow({ id: userId, platformId })
    })

    app.post('/me', UpdateMeRequest, async (req) => {
        const userId = req.principal.id
        const user = await userService.getOrThrow({ id: userId })
        const identityId = user.identityId
        const platformId = req.principal.platform.id

        const imageUrl = await fileService(app.log).uploadPublicAsset({
            file: req.body.profilePicture,
            type: FileType.USER_PROFILE_PICTURE,
            platformId,
            allowedMimeTypes: PROFILE_PICTURE_ALLOWED_TYPES,
            maxFileSizeInBytes: AP_MAXIMUM_PROFILE_PICTURE_SIZE,
            metadata: { identityId },
        })

        if (!isNil(imageUrl)) {
            await userIdentityService(app.log).update(identityId, { imageUrl })
        }

        return userIdentityService(app.log).getBasicInformation(identityId)
    })

    app.post('/me/accept-terms', AcceptTermsRequest, async (req) => {
        const userId = req.principal.id
        await userRepo().update({ id: userId }, { termsAcceptedAt: dayjs().toISOString() })
        return { success: true }
    })

    app.delete('/me/profile-picture', DeleteProfilePictureRequest, async (req) => {
        const userId = req.principal.id
        const user = await userService.getOrThrow({ id: userId })
        const identityId = user.identityId

        await userIdentityService(app.log).update(identityId, { imageUrl: null })

        return { success: true }
    })

}

const GetUserByIdRequest = {
    schema: {
        params: Type.Object({
            id: ApId,
        }),
        response: {
            [StatusCodes.OK]: UserWithBadges,
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

const CurrentUserResponse = Type.Object({
    id: Type.String(),
    email: Type.String(),
    firstName: Type.Optional(Type.String()),
    lastName: Type.Optional(Type.String()),
    platformId: Type.String(),
    projectId: Type.String(),
})

const GetMeRequest = {
    schema: {
        response: {
            [StatusCodes.OK]: CurrentUserResponse,
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

const UpdateMeRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        consumes: ['multipart/form-data'],
        body: Type.Object({
            profilePicture: Type.Optional(ApMultipartFile),
        }),
        response: {
            [StatusCodes.OK]: UpdateMeResponse,
        },
    },
}

const AcceptTermsRequest = {
    schema: {
        response: {
            [StatusCodes.OK]: Type.Object({
                success: Type.Boolean(),
            }),
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

const DeleteProfilePictureRequest = {
    schema: {
        response: {
            [StatusCodes.OK]: Type.Object({
                success: Type.Boolean(),
            }),
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}
