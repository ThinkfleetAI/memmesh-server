import { securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateOAuthClientRequest,
    ListOAuthClientsRequest,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateOAuthClientRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { oauthClientService } from './oauth-client-service'

const DEFAULT_LIST_LIMIT = 20

/**
 * Platform-admin management of OAuth clients.
 *
 * Most connectors never touch this: Claude and ChatGPT register themselves
 * through RFC 7591 `/register` and need no credential at all. This exists for
 * the clients that can't — the ones with an "OAuth Client ID / Secret" box that
 * has to be filled in by hand — and for revoking any client, dynamic or not,
 * when a connector should stop working.
 *
 * Admin-only on purpose: a client row is a callback allowlist, and anyone who
 * can add an entry can add a callback that receives authorization codes.
 */
export const oauthClientController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/', ListRoute, async (req) => {
        return oauthClientService(req.log).list({
            platformId: req.principal.platform.id,
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? DEFAULT_LIST_LIMIT,
        })
    })

    app.get('/:id', GetRoute, async (req) => {
        return oauthClientService(req.log).getOneOrThrow({
            id: req.params.id,
            platformId: req.principal.platform.id,
        })
    })

    /** The response carries the secret. It is never retrievable again. */
    app.post('/', CreateRoute, async (req, reply) => {
        const created = await oauthClientService(req.log).create({
            platformId: req.principal.platform.id,
            displayName: req.body.displayName,
            redirectUris: req.body.redirectUris,
        })
        return reply.status(201).send(created)
    })

    app.patch('/:id', UpdateRoute, async (req) => {
        return oauthClientService(req.log).update({
            id: req.params.id,
            platformId: req.principal.platform.id,
            request: req.body,
        })
    })

    /** Invalidates the previous secret immediately — no overlap window. */
    app.post('/:id/rotate-secret', RotateRoute, async (req) => {
        return oauthClientService(req.log).rotateSecret({
            id: req.params.id,
            platformId: req.principal.platform.id,
        })
    })

    /** Cascades to the client's live tokens, so connections drop at once. */
    app.delete('/:id', DeleteRoute, async (req, reply) => {
        await oauthClientService(req.log).delete({
            id: req.params.id,
            platformId: req.principal.platform.id,
        })
        return reply.status(204).send()
    })
}

// ── Route configs ─────────────────────────────────────────────────────────

const AdminSecurity = {
    config: { security: securityAccess.platformAdminOnly([PrincipalType.USER]) },
    schema: {
        tags: ['oauth-client'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ListRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'List the OAuth clients registered on this platform',
        querystring: ListOAuthClientsRequest,
    },
}

const GetRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'Get one OAuth client',
        params: Type.Object({ id: ApId }),
    },
}

const CreateRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'Register a managed OAuth client. Returns the client secret exactly once.',
        body: CreateOAuthClientRequest,
    },
}

const UpdateRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'Update an OAuth client\'s name, redirect URIs, or revoked flag',
        params: Type.Object({ id: ApId }),
        body: UpdateOAuthClientRequest,
    },
}

const RotateRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'Issue a new client secret and invalidate the old one immediately',
        params: Type.Object({ id: ApId }),
    },
}

const DeleteRoute = {
    ...AdminSecurity,
    schema: {
        ...AdminSecurity.schema,
        description: 'Delete an OAuth client and revoke its live tokens',
        params: Type.Object({ id: ApId }),
    },
}
