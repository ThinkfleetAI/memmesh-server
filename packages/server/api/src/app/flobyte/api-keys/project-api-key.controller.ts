import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ApId,
    ApiKeyResponseWithoutValue,
    ApiKeyResponseWithValue,
    CreateApiKeyRequest,
    ErrorCode,
    MEMORY_API_SCOPE_CATALOG,
    MEMORY_API_SCOPES,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateApiKeyRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { floByteApiKeyService } from './api-key.service'

/**
 * Project-scoped API keys controller. Project admins can issue keys that
 * cover their project (optionally scoped to a single location inside it).
 * Unified with the platform-admin controller — both write to the same
 * `flobyte_api_key` table. Project-scoped lists only return keys whose
 * projectIds includes the route param, OR keys with no project restriction
 * (platform-wide keys are visible for transparency).
 */
export const floByteApiKeyProjectController: FastifyPluginAsyncTypebox = async (app) => {
    const WriteRoute = {
        config: {
            security: securityAccess.project(
                [PrincipalType.USER],
                Permission.WRITE_PROJECT,
                { type: ProjectResourceType.PARAM },
            ),
        },
        schema: {
            tags: ['api-keys'],
            params: Type.Object({ projectId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }

    const ReadRoute = {
        config: {
            security: securityAccess.project(
                [PrincipalType.USER, PrincipalType.SERVICE],
                Permission.READ_PROJECT,
                { type: ProjectResourceType.PARAM },
            ),
        },
        schema: {
            tags: ['api-keys'],
            params: Type.Object({ projectId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }

    app.get('/', {
        ...ReadRoute,
        schema: {
            ...ReadRoute.schema,
            description: 'List API keys issued for this project',
        },
    }, async (req) => {
        const page = await floByteApiKeyService.list({
            platformId: req.principal.platform.id,
            projectId: req.params.projectId,
        })
        // Hide system-managed keys (createdByUserId IS NULL) from the
        // tenant-facing list. These are provisioned by the platform itself
        // (e.g. Airbyte ingestion keys created by the wizard) and life-
        // cycled with their parent integration. Tenants can revoke their
        // own integration via the connection UI; they can't manage these
        // keys directly. Platform admins see them via /v1/api-keys.
        return page.data
            .filter((k) => k.createdByUserId !== null && k.createdByUserId !== undefined)
            .map(stripHashed)
    })

    app.get('/scopes', {
        ...ReadRoute,
        schema: {
            ...ReadRoute.schema,
            description: 'List available scope strings for API keys, with UI grouping + labels',
            response: {
                [StatusCodes.OK]: Type.Object({
                    // Flat list kept for back-compat with any older client.
                    scopes: Type.Array(Type.String()),
                    // Grouped, labelled catalog the console renders.
                    catalog: Type.Array(Type.Object({
                        scope: Type.String(),
                        group: Type.String(),
                        label: Type.String(),
                        description: Type.String(),
                    })),
                }),
            },
        },
    }, async () => {
        return { scopes: MEMORY_API_SCOPES, catalog: MEMORY_API_SCOPE_CATALOG }
    })

    app.post('/', {
        ...WriteRoute,
        schema: {
            ...WriteRoute.schema,
            description: 'Create a project-scoped API key. Plaintext value returned ONCE.',
            body: CreateApiKeyRequest,
            response: {
                [StatusCodes.CREATED]: ApiKeyResponseWithValue,
            },
        },
    }, async (req, res) => {
        // Force the project scope on project-issued keys — admin can't accidentally
        // issue a platform-wide key from a project dashboard.
        const projectIds = Array.from(
            new Set([req.params.projectId, ...(req.body.projectIds ?? [])]),
        )
        const apiKey = await floByteApiKeyService.add({
            platformId: req.principal.platform.id,
            displayName: req.body.displayName,
            createdByUserId: req.principal.id,
            permissions: req.body.permissions,
            projectIds,
            locationId: req.body.locationId ?? null,
            rateLimitPerMinute: req.body.rateLimitPerMinute ?? null,
            expiresAt: req.body.expiresAt ?? null,
        })
        return res.status(StatusCodes.CREATED).send(apiKey)
    })

    app.patch('/:keyId', {
        ...WriteRoute,
        schema: {
            ...WriteRoute.schema,
            description: 'Update a project-scoped API key',
            params: Type.Object({ projectId: ApId, keyId: ApId }),
            body: UpdateApiKeyRequest,
        },
    }, async (req) => {
        const existing = await floByteApiKeyService.getByIdOrNull(req.params.keyId)
        if (!existing) throwNotFound(req.params.keyId)
        assertKeyCoversProject(existing!.projectIds ?? [], req.params.projectId)
        const updated = await floByteApiKeyService.update({
            id: req.params.keyId,
            platformId: req.principal.platform.id,
            request: req.body,
            log: req.log,
        })
        return stripHashed(updated)
    })

    app.delete('/:keyId', {
        ...WriteRoute,
        schema: {
            ...WriteRoute.schema,
            description: 'Revoke a project-scoped API key (soft-delete)',
            params: Type.Object({ projectId: ApId, keyId: ApId }),
            response: {
                [StatusCodes.OK]: Type.Object({ revoked: Type.Literal(true) }),
            },
        },
    }, async (req) => {
        const existing = await floByteApiKeyService.getByIdOrNull(req.params.keyId)
        if (!existing) throwNotFound(req.params.keyId)
        assertKeyCoversProject(existing!.projectIds ?? [], req.params.projectId)
        await floByteApiKeyService.revoke({
            id: req.params.keyId,
            platformId: req.principal.platform.id,
            revokedByUserId: req.principal.id,
        })
        return { revoked: true as const }
    })
}

function stripHashed(row: { hashedValue?: string } & Record<string, unknown>): Record<string, unknown> {
    const { hashedValue: _discard, ...rest } = row
    return rest
}

function throwNotFound(id: string): never {
    throw new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityId: id, entityType: 'ApiKey' },
    })
}

function assertKeyCoversProject(projectIds: string[], projectId: string): void {
    if (projectIds.length === 0) return // platform-wide key — project admin can still see it
    if (projectIds.includes(projectId)) return
    throw new ActivepiecesError({
        code: ErrorCode.AUTHORIZATION,
        params: { message: 'API key does not belong to this project' },
    })
}
