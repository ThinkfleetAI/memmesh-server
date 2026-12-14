import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { ListProvidersRequest, PrincipalType } from '@activepieces/shared'
import { securityAccess } from '@activepieces/server-shared'
import { providerService } from './provider.service'

export const providerController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/', ListProvidersRequestSchema, async (request) => {
        return providerService(request.log).list({
            cursor: request.query.cursor,
            limit: request.query.limit ?? 50,
            authMode: request.query.authMode,
            category: request.query.category,
            search: request.query.search,
        })
    })

    app.get('/:slug', GetProviderRequestSchema, async (request) => {
        return providerService(request.log).getBySlugOrThrow(request.params.slug)
    })

    app.patch('/:slug/native-oauth', ToggleNativeOAuthSchema, async (request) => {
        return providerService(request.log).setNativeOAuthEnabled(
            request.params.slug,
            request.body.enabled,
        )
    })
}

const ListProvidersRequestSchema = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['providers'],
        description: 'List available API providers',
        querystring: ListProvidersRequest,
    },
}

const GetProviderRequestSchema = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['providers'],
        description: 'Get a provider by slug',
        params: Type.Object({
            slug: Type.String(),
        }),
    },
}

const ToggleNativeOAuthSchema = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['providers'],
        description: 'Enable or disable native OAuth for a provider (bypasses Composio)',
        params: Type.Object({ slug: Type.String() }),
        body: Type.Object({ enabled: Type.Boolean() }),
    },
}
