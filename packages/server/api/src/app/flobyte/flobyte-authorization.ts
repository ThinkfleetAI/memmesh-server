import {
    ActivepiecesError,
    ErrorCode,
    isNil,
    PlatformWithoutSensitiveData,
    PrincipalType,
} from '@activepieces/shared'
import { onRequestAsyncHookHandler } from 'fastify'
import { platformService } from '../platform/platform.service'

export const platformMustHaveFeatureEnabled = (handler: (platform: PlatformWithoutSensitiveData) => boolean): onRequestAsyncHookHandler =>
    async (request, _res) => {
        // A route with no `config.security` establishes no principal — it
        // self-authenticates in its own handler (the MCP streamable-http route
        // validates its own token). This hook can't read a platform off a
        // principal that isn't there, so skip: the self-authing route is
        // responsible for its own feature gating. Without this guard,
        // `'platform' in undefined` threw a TypeError and every such request
        // 500'd before its handler ran.
        if (isNil(request.principal)) {
            return
        }
        const platformId = 'platform' in request.principal ? request.principal.platform.id : null

        if (isNil(platformId)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Platform ID is required',
                },
            })
        }

        const platform = await platformService.getOneWithPlanOrThrow(platformId)
        const enabled = handler(platform)

        if (!enabled) {
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: {
                    message: 'Feature is disabled',
                },
            })
        }
    }
