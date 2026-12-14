import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { ApId, CreateSecretRequest, Permission, PlatformSecret, PlatformSecretWithValue, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { secretBrokerService } from './secret-broker-service'
import { secretManagerService } from './secret-manager-service'

/**
 * Secrets manager routes (design-doc §11.5). CRUD over connector credentials.
 * There is deliberately NO read-back-value route — a stored secret's value is
 * write-only; only the internal connector-refresh decrypts it. Reuses the
 * project WRITE_BRAIN/READ_BRAIN permissions (secrets belong to live brains).
 */
export const secretController: FastifyPluginAsyncTypebox = async (app) => {
    // POST — create a secret (returns METADATA only; value is never echoed back).
    app.post('/', {
        config: {
            security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.WRITE_BRAIN, { type: ProjectResourceType.PARAM }),
        },
        schema: {
            tags: ['secret'],
            params: Type.Object({ projectId: ApId }),
            body: CreateSecretRequest,
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            response: { 200: PlatformSecret },
        },
    }, async (req) => {
        return secretManagerService(req.log).create({
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            ownerId: req.principal.type === PrincipalType.USER ? req.principal.id : null,
            request: req.body,
        })
    })

    // GET /:secretId/reveal — human copy-my-own-credential. USER principals
    // only (never SERVICE), gated by READ_SECRETS (more sensitive than the
    // READ_BRAIN list). This is the deliberate exception to the write-only
    // rule, added for the management UI; machine access still goes through the
    // time-boxed broker, which never returns a value.
    app.get('/:secretId/reveal', {
        config: {
            security: securityAccess.project([PrincipalType.USER], Permission.READ_SECRETS, { type: ProjectResourceType.PARAM }),
        },
        schema: {
            tags: ['secret'],
            params: Type.Object({ projectId: ApId, secretId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            response: { 200: PlatformSecretWithValue },
        },
    }, async (req) => {
        return secretManagerService(req.log).reveal({
            platformId: req.principal.platform.id,
            id: req.params.secretId,
        })
    })

    // GET — list secret METADATA (never values).
    app.get('/', {
        config: {
            security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.READ_BRAIN, { type: ProjectResourceType.PARAM }),
        },
        schema: {
            tags: ['secret'],
            params: Type.Object({ projectId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            response: { 200: Type.Array(PlatformSecret) },
        },
    }, async (req) => {
        return secretManagerService(req.log).list({ platformId: req.principal.platform.id, projectId: req.projectId })
    })

    // GET /grants — the secrets-broker audit view: recent access grants/denies
    // for this project (read-only; no secret material). READ_BRAIN like the list.
    app.get('/grants', {
        config: {
            security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.READ_BRAIN, { type: ProjectResourceType.PARAM }),
        },
        schema: {
            tags: ['secret'],
            params: Type.Object({ projectId: ApId }),
            querystring: Type.Object({ limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })) }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        return secretBrokerService(req.log).listGrants({
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            limit: req.query.limit,
        })
    })

    // DELETE — remove a secret.
    app.delete('/:secretId', {
        config: {
            security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.WRITE_BRAIN, { type: ProjectResourceType.PARAM }),
        },
        schema: {
            tags: ['secret'],
            params: Type.Object({ projectId: ApId, secretId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        await secretManagerService(req.log).delete({ platformId: req.principal.platform.id, id: req.params.secretId })
        return { deleted: true }
    })
}
