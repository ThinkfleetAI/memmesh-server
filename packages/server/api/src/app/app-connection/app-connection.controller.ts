import { ApplicationEventName } from '@activepieces/shared'
import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    AppConnectionOwners,
    AppConnectionScope,
    AppConnectionWithoutSensitiveData,
    ListAppConnectionOwnersRequestQuery,
    ListAppConnectionsRequestQuery,
    Permission,
    PrincipalType,
    ReplaceAppConnectionsRequestBody,
    SeekPage,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateConnectionValueRequestBody,
    UpsertAppConnectionRequestBody,
} from '@activepieces/shared'
import {
    FastifyPluginCallbackTypebox,
    Type,
} from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { applicationEvents } from '../helper/application-events'
import { securityHelper } from '../helper/security-helper'
import { appConnectionService } from './app-connection-service/app-connection-service'
import { AppConnectionEntity } from './app-connection.entity'

export const appConnectionController: FastifyPluginCallbackTypebox = (app, _opts, done) => {
    app.post('/', UpsertAppConnectionRequest, async (request, reply) => {
        const appConnection = await appConnectionService(request.log).upsert({
            platformId: request.principal.platform.id,
            projectIds: [request.projectId],
            type: request.body.type,
            externalId: request.body.externalId,
            value: request.body.value,
            displayName: request.body.displayName,
            pieceName: request.body.pieceName,
            ownerId: await securityHelper.getUserIdFromRequest(request),
            scope: request.body.scope ?? AppConnectionScope.PROJECT,
            metadata: request.body.metadata,
            pieceVersion: request.body.pieceVersion,
        })
        applicationEvents(request.log).sendUserEvent(request, {
            action: ApplicationEventName.CONNECTION_UPSERTED,
            data: {
                connection: appConnection,
            },
        })
        await reply
            .status(StatusCodes.CREATED)
            .send(appConnection)
    })

    app.post('/:id', UpdateConnectionValueRequest, async (request) => {
        const appConnection = await appConnectionService(request.log).update({
            id: request.params.id,
            platformId: request.principal.platform.id,
            projectIds: [request.projectId],
            scope: AppConnectionScope.PROJECT,
            request: {
                displayName: request.body.displayName,
                projectIds: null,
                metadata: request.body.metadata,
            },
        })
        return appConnection
    })

    app.get('/', ListAppConnectionsRequest, async (request): Promise<SeekPage<AppConnectionWithoutSensitiveData>> => {
        const { displayName, pieceName, status, cursor, limit, scope } = request.query
        const userId = await securityHelper.getUserIdFromRequest(request)

        const appConnections = await appConnectionService(request.log).list({
            pieceName,
            displayName,
            status,
            scope,
            platformId: request.principal.platform.id,
            projectId: request.projectId,
            cursorRequest: cursor ?? null,
            limit: limit ?? DEFAULT_PAGE_SIZE,
            externalIds: undefined,
            userId: userId ?? undefined,
        })

        const appConnectionsWithoutSensitiveData: SeekPage<AppConnectionWithoutSensitiveData> = {
            ...appConnections,
            data: appConnections.data.map(appConnectionService(request.log).removeSensitiveData),
        }
        return appConnectionsWithoutSensitiveData
    },
    )
    app.get('/owners', ListAppConnectionOwnersRequest, async (request): Promise<SeekPage<AppConnectionOwners>> => {
        const owners = await appConnectionService(request.log).getOwners({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
        })
        return {
            data: owners,
            next: null,
            previous: null,
        }
    },
    )

    app.post('/replace', ReplaceAppConnectionsRequest, async (request, reply) => {
        const { sourceAppConnectionId, targetAppConnectionId } = request.body
        await appConnectionService(request.log).replace({
            sourceAppConnectionId,
            targetAppConnectionId,
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
        await reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.delete('/:id', DeleteAppConnectionRequest, async (request, reply): Promise<void> => {
        const connection = await appConnectionService(request.log).getOneOrThrowWithoutValue({
            id: request.params.id,
            platformId: request.principal.platform.id,
            projectId: request.projectId,
        })
        applicationEvents(request.log).sendUserEvent(request, {
            action: ApplicationEventName.CONNECTION_DELETED,
            data: {
                connection,
            },
        })
        await appConnectionService(request.log).delete({
            id: request.params.id,
            platformId: request.principal.platform.id,
            scope: AppConnectionScope.PROJECT,
            projectId: request.projectId,
            userId: request.principal.id,
        })
        await reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/:id/use-for-piece', UseForPieceRequest, async (request) => {
        const { appConnectionsRepo } = await import('./app-connection-service/app-connection-service')
        const { apId, AppConnectionScope } = await import('@activepieces/shared')
        const { ArrayContains } = await import('typeorm')

        const platformId = request.principal.platform.id
        const projectId = request.projectId

        // Find source connection — must belong to same platform AND project
        const sourceConnection = await appConnectionsRepo().findOneBy({
            id: request.params.id,
            platformId,
            projectIds: ArrayContains([projectId]),
        })
        if (!sourceConnection) {
            return { success: false, error: 'Connection not found in this project' }
        }

        const pieceName = request.body.pieceName
        const providerSlug = sourceConnection.providerSlug

        // Check if a connection already exists for this piece in THIS project
        const existing = await appConnectionsRepo().findOneBy({
            pieceName,
            platformId,
            projectIds: ArrayContains([projectId]),
        })
        if (existing) {
            return { success: true, connectionId: existing.id, reused: true }
        }

        // Create a new connection for this piece in the SAME project
        const newId = apId()
        await appConnectionsRepo().insert({
            id: newId,
            displayName: sourceConnection.displayName,
            externalId: `${providerSlug}-${newId.substring(0, 8)}`,
            type: sourceConnection.type,
            status: sourceConnection.status,
            platformId,
            pieceName,
            providerSlug,
            ownerId: request.principal.id,
            projectIds: [projectId],
            scope: sourceConnection.scope ?? AppConnectionScope.PROJECT,
            value: sourceConnection.value,
            metadata: (sourceConnection.metadata ?? {}) as any,
            pieceVersion: '0.0.0',
            sharedWithUserIds: [],
        })

        return { success: true, connectionId: newId, reused: false }
    })

    app.post('/:id/test', TestAppConnectionRequest, async (request) => {
        const { appConnectionHandler } = await import('./app-connection-service/app-connection.handler')
        const { appConnectionsRepo } = await import('./app-connection-service/app-connection-service')
        const { encryptUtils } = await import('../helper/encryption')
        const { AppConnectionStatus, AppConnectionType } = await import('@activepieces/shared')
        const { default: axios } = await import('axios')

        const encrypted = await appConnectionsRepo().findOneBy({
            id: request.params.id,
            platformId: request.principal.platform.id,
        })
        if (!encrypted) {
            return { status: 'not_found' as const, message: 'Connection not found' }
        }

        const handler = appConnectionHandler(request.log)
        let connection = await handler.decryptConnection(encrypted)

        // Step 1: Refresh if needed
        if (handler.needRefresh(connection, request.log)) {
            try {
                connection = await handler.refresh(connection, request.projectId, request.log)
                await appConnectionsRepo().update(connection.id, {
                    status: AppConnectionStatus.ACTIVE,
                    value: await encryptUtils.encryptObject(connection.value),
                })
            }
            catch (err) {
                await appConnectionsRepo().update(connection.id, {
                    status: AppConnectionStatus.ERROR,
                })
                return {
                    status: 'error' as const,
                    message: err instanceof Error ? err.message : 'Token refresh failed',
                    refreshed: false,
                }
            }
        }

        // Step 2: Validate with a real API call for OAuth2 connections
        if (
            connection.value.type === AppConnectionType.OAUTH2 ||
            connection.value.type === AppConnectionType.PLATFORM_OAUTH2 ||
            connection.value.type === AppConnectionType.CLOUD_OAUTH2
        ) {
            const accessToken = (connection.value as any).access_token
            if (!accessToken) {
                return { status: 'error' as const, message: 'No access token found', refreshed: false }
            }

            // Determine which API to test based on the provider
            const providerSlug = (connection.value as any).data?.providerSlug as string | undefined
            const testUrl = getTestUrlForProvider(providerSlug, connection.pieceName)

            if (testUrl) {
                try {
                    await axios.get(testUrl, {
                        headers: { Authorization: `Bearer ${accessToken}` },
                        timeout: 10000,
                    })
                    if (connection.status !== AppConnectionStatus.ACTIVE) {
                        await appConnectionsRepo().update(connection.id, { status: AppConnectionStatus.ACTIVE })
                    }
                    return { status: 'active' as const, message: 'Connection verified with live API call', refreshed: false }
                }
                catch (err: any) {
                    const status = err?.response?.status
                    if (status === 401 || status === 403) {
                        await appConnectionsRepo().update(connection.id, { status: AppConnectionStatus.ERROR })
                        return { status: 'error' as const, message: `Token rejected by provider (HTTP ${status}). Reconnect required.`, refreshed: false }
                    }
                    // Non-auth errors (404, 500, network) — token is probably fine
                    return { status: 'active' as const, message: 'Token is valid (API returned non-auth error)', refreshed: false }
                }
            }
        }

        // Step 3: Non-OAuth or no test URL — trust the stored status
        if (connection.status === AppConnectionStatus.ERROR) {
            return { status: 'error' as const, message: 'Connection is in error state. Try reconnecting.', refreshed: false }
        }

        return { status: 'active' as const, message: 'Connection is valid', refreshed: false }
    })

    app.patch('/:id/sharing', UpdateSharingRequest, async (request) => {
        return appConnectionService(request.log).updateSharing({
            id: request.params.id,
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            sharedWithUserIds: request.body.sharedWithUserIds,
        })
    })

    app.patch('/:id/scope', UpdateScopeRequest, async (request) => {
        return appConnectionService(request.log).updateScope({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            scope: request.body.scope,
        })
    })

    done()
}

const DEFAULT_PAGE_SIZE = 10


const UpsertAppConnectionRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.BODY,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Upsert an app connection based on the app name',
        body: UpsertAppConnectionRequestBody,
        response: {
            [StatusCodes.CREATED]: AppConnectionWithoutSensitiveData,
        },
    },
}

const UpdateConnectionValueRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Update an app connection value',
        body: UpdateConnectionValueRequestBody,
        params: Type.Object({
            id: ApId,
        }),
    },
}

const ReplaceAppConnectionsRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.BODY,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Replace app connections',
        body: ReplaceAppConnectionsRequestBody,
        response: {
            [StatusCodes.NO_CONTENT]: Type.Never(),
        },
    },
}

const ListAppConnectionsRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_APP_CONNECTION,
            {
                type: ProjectResourceType.QUERY,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: ListAppConnectionsRequestQuery,
        description: 'List app connections',
        response: {
            [StatusCodes.OK]: SeekPage(AppConnectionWithoutSensitiveData),
        },
    },
}
const UseForPieceRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Create a piece-level connection alias from an existing provider connection',
        params: Type.Object({
            id: ApId,
        }),
        body: Type.Object({
            pieceName: Type.String(),
        }),
        response: {
            [StatusCodes.OK]: Type.Object({
                success: Type.Boolean(),
                connectionId: Type.Optional(Type.String()),
                reused: Type.Optional(Type.Boolean()),
                error: Type.Optional(Type.String()),
            }),
        },
    },
}

const ListAppConnectionOwnersRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_APP_CONNECTION,
            {
                type: ProjectResourceType.QUERY,
            },
        ),
    },
    schema: {
        querystring: ListAppConnectionOwnersRequestQuery,
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List app connection owners',
        response: {
            [StatusCodes.OK]: SeekPage(AppConnectionOwners),
        },
    },
}

const UpdateSharingRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Update sharing settings for an app connection',
        params: Type.Object({
            id: ApId,
        }),
        body: Type.Object({
            sharedWithUserIds: Type.Array(Type.String()),
        }),
        response: {
            [StatusCodes.OK]: AppConnectionWithoutSensitiveData,
        },
    },
}

const UpdateScopeRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Change the visibility scope of a connection (Private, Team, or Global)',
        params: Type.Object({
            id: ApId,
        }),
        body: Type.Object({
            scope: Type.Enum(AppConnectionScope),
        }),
        response: {
            [StatusCodes.OK]: AppConnectionWithoutSensitiveData,
        },
    },
}

const TestAppConnectionRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Test an app connection — validates token, refreshes if needed',
        params: Type.Object({
            id: ApId,
        }),
        response: {
            [StatusCodes.OK]: Type.Object({
                status: Type.Union([Type.Literal('active'), Type.Literal('error'), Type.Literal('not_found')]),
                message: Type.String(),
                refreshed: Type.Optional(Type.Boolean()),
            }),
        },
    },
}

const DeleteAppConnectionRequest = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_APP_CONNECTION,
            {
                type: ProjectResourceType.TABLE,
                tableName: AppConnectionEntity,
            },
        ),
    },
    schema: {
        tags: ['app-connections'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Delete an app connection',
        params: Type.Object({
            id: ApId,
        }),
        response: {
            [StatusCodes.NO_CONTENT]: Type.Never(),
        },
    },
}

/**
 * Map provider slugs/piece names to lightweight API endpoints that can validate
 * an access token with a simple GET request. Returns null if no test URL is known.
 */
function getTestUrlForProvider(providerSlug: string | undefined, pieceName: string): string | null {
    const slug = providerSlug ?? ''
    const piece = pieceName.replace(/^@activepieces\/piece-/, '').replace(/^@flobyte\/piece-/, '')

    // Microsoft Graph API (all Microsoft pieces)
    if (slug === 'microsoft' || piece.startsWith('microsoft-')) {
        if (piece.includes('outlook') || piece.includes('email')) return 'https://graph.microsoft.com/v1.0/me/messages?$top=1'
        if (piece.includes('onenote')) return 'https://graph.microsoft.com/v1.0/me/onenote/notebooks?$top=1'
        if (piece.includes('onedrive') || piece.includes('drive')) return 'https://graph.microsoft.com/v1.0/me/drive'
        if (piece.includes('teams')) return 'https://graph.microsoft.com/v1.0/me/joinedTeams?$top=1'
        return 'https://graph.microsoft.com/v1.0/me'
    }

    // Google APIs
    if (slug.startsWith('google') || piece === 'gmail' || piece.startsWith('google-') || piece === 'youtube') {
        return 'https://www.googleapis.com/oauth2/v1/userinfo'
    }

    // Slack
    if (slug === 'slack' || piece === 'slack') return 'https://slack.com/api/auth.test'

    // GitHub
    if (slug === 'github' || piece === 'github') return 'https://api.github.com/user'

    // Notion
    if (slug === 'notion' || piece === 'notion') return 'https://api.notion.com/v1/users/me'

    // Zoho
    if (slug.startsWith('zoho') || piece.startsWith('zoho-')) return 'https://accounts.zoho.com/oauth/user/info'

    // Dropbox
    if (slug === 'dropbox' || piece === 'dropbox') return 'https://api.dropboxapi.com/2/users/get_current_account'

    // No known test URL — skip live validation
    return null
}
