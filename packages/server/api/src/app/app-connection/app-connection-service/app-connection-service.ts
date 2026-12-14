import { AppSystemProp } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ApEdition,
    ApEnvironment,
    apId,
    AppConnection,
    AppConnectionId,
    AppConnectionOwners,
    AppConnectionScope,
    AppConnectionStatus,
    AppConnectionType,
    AppConnectionValue,
    AppConnectionWithoutSensitiveData,
    ConnectionState,
    Cursor,
    EngineResponseStatus,
    ErrorCode,
    ExecuteValidateAuthResponse,
    isNil,
    Metadata,
    OAuth2GrantType,
    PlatformId,
    PlatformRole,
    ProjectId,
    SeekPage,
    spreadIfDefined,
    UpsertAppConnectionRequestBody,
    User,
    UserId,
    UserIdentity,
    UserWithMetaInformation,
    WorkerJobType,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import semver from 'semver'
import { OperationResponse } from 'server-worker'
import { ArrayContains, Brackets, Equal, FindOperator, FindOptionsWhere, ILike, In, IsNull } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { projectMemberService } from '../../project-members/project-member.service'
import { flowService } from '../../flows/flow/flow.service'
import { encryptUtils } from '../../helper/encryption'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { system } from '../../helper/system/system'
import {
    getPiecePackageWithoutArchive,
    pieceMetadataService,
} from '../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../project/project-service'
import { userService } from '../../user/user-service'
import { userInteractionWatcher } from '../../workers/user-interaction-watcher'
import {
    AppConnectionEntity,
    AppConnectionSchema,
} from '../app-connection.entity'
import { appConnectionHandler } from './app-connection.handler'
import { oauth2Handler } from './oauth2'
import { oauth2Util } from './oauth2/oauth2-util'
export const appConnectionsRepo = repoFactory(AppConnectionEntity)

export const appConnectionService = (log: FastifyBaseLogger) => ({
    async upsert(params: UpsertParams): Promise<AppConnectionWithoutSensitiveData> {
        const { projectIds, externalId, value, displayName, pieceName, ownerId, platformId, scope, type, status, metadata } = params
        const pieceVersion = params.pieceVersion ?? ( await pieceMetadataService(log).getOrThrow({
            name: pieceName,
            platformId,
        })).version
        validatePieceVersion(pieceVersion)
        await assertProjectIds(projectIds, platformId)
        const validatedConnectionValue = await validateConnectionValue({
            value,
            pieceName,
            projectId: projectIds[0],
            platformId,
        }, log)

        const encryptedConnectionValue = await encryptUtils.encryptObject({
            ...validatedConnectionValue,
            ...value,
        })

        const existingConnection = await appConnectionsRepo().findOneBy({
            externalId,
            scope,
            platformId,
            ...(projectIds ? { projectIds: ArrayContains(projectIds) } : {}),
        })

        const newId = existingConnection?.id ?? apId()
        const connection = {
            displayName,
            ...spreadIfDefined('ownerId', ownerId),
            status: status ?? AppConnectionStatus.ACTIVE,
            value: encryptedConnectionValue,
            externalId,
            pieceName,
            type,
            id: newId,
            scope,
            projectIds,
            platformId,
            ...spreadIfDefined('metadata', metadata),
            pieceVersion,
        }

        await appConnectionsRepo().upsert(connection, ['id'])

        const updatedConnection = await appConnectionsRepo().findOneByOrFail({
            id: newId,
            platformId,
            ...(projectIds ? { projectIds: ArrayContains(projectIds) } : {}),
            scope,
        })
        return this.removeSensitiveData(updatedConnection)
    },
    /**
     * Create a connection from an external provider (e.g. Composio) that has
     * already obtained the tokens. Skips the normal OAuth2 claim flow.
     */
    async createFromExternalProvider(params: CreateFromExternalProviderParams): Promise<AppConnectionWithoutSensitiveData> {
        const { projectIds, externalId, displayName, pieceName, ownerId, platformId, scope, type, value, metadata } = params
        let pieceVersion = params.pieceVersion
        if (!pieceVersion) {
            try {
                const pieceMeta = await pieceMetadataService(log).getOrThrow({
                    name: pieceName,
                    platformId,
                })
                pieceVersion = pieceMeta.version
            }
            catch (err) {
                log.warn({ err, pieceName, platformId }, 'Piece metadata not found for external provider connection, using fallback version')
                pieceVersion = '0.0.0'
            }
        }
        validatePieceVersion(pieceVersion)
        await assertProjectIds(projectIds, platformId)

        const encryptedConnectionValue = await encryptUtils.encryptObject(value)

        const existingConnection = await appConnectionsRepo().findOneBy({
            externalId,
            scope,
            platformId,
            ...(projectIds ? { projectIds: ArrayContains(projectIds) } : {}),
        })

        const newId = existingConnection?.id ?? apId()
        const connection = {
            displayName,
            ...spreadIfDefined('ownerId', ownerId),
            status: AppConnectionStatus.ACTIVE,
            value: encryptedConnectionValue,
            externalId,
            pieceName,
            providerSlug: params.providerSlug ?? null,
            type,
            id: newId,
            scope,
            projectIds,
            platformId,
            ...spreadIfDefined('metadata', metadata),
            pieceVersion,
        }

        await appConnectionsRepo().upsert(connection, ['id'])

        const updatedConnection = await appConnectionsRepo().findOneByOrFail({
            id: newId,
            platformId,
            ...(projectIds ? { projectIds: ArrayContains(projectIds) } : {}),
            scope,
        })
        return this.removeSensitiveData(updatedConnection)
    },
    async update(params: UpdateParams): Promise<AppConnectionWithoutSensitiveData> {
        const { projectIds, id, request, scope, platformId } = params

        if (!isNil(request.projectIds)) {
            await assertProjectIds(request.projectIds, platformId)
        }

        const filter: FindOptionsWhere<AppConnectionSchema> = {
            id,
            scope,
            platformId,
            ...(projectIds ? { projectIds: ArrayContains(projectIds) } : {}),
        }

        await appConnectionsRepo().update(filter, {
            displayName: request.displayName,
            ...spreadIfDefined('projectIds', request.projectIds),
            ...spreadIfDefined('metadata', request.metadata),
        })

        const updatedConnection = await appConnectionsRepo().findOneByOrFail(filter)
        return this.removeSensitiveData(updatedConnection)
    },
    async getOne({
        projectId,
        platformId,
        externalId,
        userId,
    }: GetOneByName): Promise<AppConnection | null> {
        const queryBuilder = appConnectionsRepo()
            .createQueryBuilder('app_connection')
            .where({
                projectIds: ArrayContains([projectId]),
                externalId,
                platformId,
            })

        // User-scoped filtering + cascade resolution (USER > PROJECT > PLATFORM)
        if (!isNil(userId)) {
            queryBuilder.andWhere(new Brackets(qb => {
                // USER scope: only if owned by this user
                qb.where(new Brackets(userQb => {
                    userQb.where('app_connection.scope = :userScope', { userScope: AppConnectionScope.USER })
                        .andWhere('app_connection."ownerId" = :userId', { userId })
                }))
                    // PROJECT scope: owned by user, shared with user, or legacy (no owner)
                    .orWhere(new Brackets(projectQb => {
                        projectQb.where('app_connection.scope = :projectScope', { projectScope: AppConnectionScope.PROJECT })
                            .andWhere(new Brackets(accessQb => {
                                accessQb.where('app_connection."ownerId" = :userId', { userId })
                                    .orWhere('app_connection."sharedWithUserIds" @> ARRAY[:userId]::text[]', { userId })
                                    .orWhere('app_connection."ownerId" IS NULL')
                            }))
                    }))
                    // PLATFORM scope: always visible
                    .orWhere('app_connection.scope = :platformScope', { platformScope: AppConnectionScope.PLATFORM })
            }))
        }

        // Get all candidates and pick highest priority (USER > PROJECT > PLATFORM)
        const candidates = await queryBuilder.getMany()
        const scopePriority: Record<string, number> = {
            [AppConnectionScope.USER]: 0,
            [AppConnectionScope.PROJECT]: 1,
            [AppConnectionScope.PLATFORM]: 2,
        }
        candidates.sort((a, b) => (scopePriority[a.scope] ?? 99) - (scopePriority[b.scope] ?? 99))
        const encryptedAppConnection = candidates[0] ?? null

        if (isNil(encryptedAppConnection)) {
            return null
        }
        const connection = await this.decryptAndRefreshConnection(encryptedAppConnection, projectId, log)

        if (isNil(connection)) {
            return null
        }

        const owner = isNil(connection.ownerId) ? null : await userService.getMetaInformation({
            id: connection.ownerId,
        })
        return {
            ...connection,
            owner,
        }
    },

    async getOneOrThrowWithoutValue(params: GetOneParams): Promise<AppConnectionWithoutSensitiveData> {
        const connectionById = await appConnectionsRepo().findOneBy({
            id: params.id,
            platformId: params.platformId,
            ...(params.projectId ? { projectIds: ArrayContains([params.projectId]) } : {}),
        })
        if (isNil(connectionById)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'AppConnection',
                    entityId: params.id,
                },
            })
        }
        return this.removeSensitiveData(connectionById)
    },

    async getManyConnectionStates(params: GetManyParams): Promise<ConnectionState[]> {
        const connections = await appConnectionsRepo().find({
            where: {
                projectIds: ArrayContains([params.projectId]),
            },
        })
        return connections.map((connection) => ({
            externalId: connection.externalId,
            pieceName: connection.pieceName,
            displayName: connection.displayName,
        }))
    },

    async replace(params: ReplaceParams): Promise<void> {
        const { sourceAppConnectionId, targetAppConnectionId, projectId, platformId, userId } = params
        const sourceAppConnection = await this.getOneOrThrowWithoutValue({
            id: sourceAppConnectionId,
            projectId,
            platformId,
        })
        
        const targetAppConnection = await this.getOneOrThrowWithoutValue({
            id: targetAppConnectionId,
            projectId,
            platformId,
        })
        
        if (sourceAppConnection.pieceName !== targetAppConnection.pieceName) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: {
                    message: 'Connections must be from the same app',
                },
            })
        }

        const flows = await flowService(log).list({
            projectIds: [projectId],
            cursorRequest: null,
            limit: 1000,
            folderId: undefined,
            name: undefined,
            status: undefined,
            connectionExternalIds: [sourceAppConnection.externalId],
        })

        await appConnectionHandler(log).updateFlowsWithAppConnection(flows.data, {
            appConnection: sourceAppConnection,
            newAppConnection: targetAppConnection,
            userId,
        })

        await this.delete({
            id: sourceAppConnection.id,
            platformId,
            scope: sourceAppConnection.scope,
            projectId,
        })
    },

    async delete(params: DeleteParams): Promise<void> {
        // If userId is provided, verify the user owns this connection before deleting
        if (!isNil(params.userId)) {
            const connection = await appConnectionsRepo().findOneBy({
                id: params.id,
                platformId: params.platformId,
            })
            if (connection && connection.scope === AppConnectionScope.PROJECT
                && !isNil(connection.ownerId) && connection.ownerId !== params.userId) {
                throw new ActivepiecesError({
                    code: ErrorCode.AUTHORIZATION,
                    params: {
                        message: 'You can only delete connections you own',
                    },
                })
            }
        }
        await appConnectionsRepo().delete({
            id: params.id,
            platformId: params.platformId,
            scope: params.scope,
            ...(params.projectId ? { projectIds: ArrayContains([params.projectId]) } : {}),
        })
    },

    async list({
        projectId,
        pieceName,
        providerSlug,
        cursorRequest,
        displayName,
        status,
        limit,
        scope,
        platformId,
        externalIds,
        userId,
    }: ListParams): Promise<SeekPage<AppConnection>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: AppConnectionEntity,
            query: {
                limit,
                order: 'ASC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })

        const querySelector: Record<string, string | FindOperator<string>> = {
            ...(projectId ? { projectIds: ArrayContains([projectId]) } : {}),
            ...spreadIfDefined('scope', scope),
            platformId,
        }
        if (!isNil(pieceName)) {
            querySelector.pieceName = Equal(pieceName)
        }
        if (!isNil(providerSlug)) {
            querySelector.providerSlug = Equal(providerSlug)
        }
        if (!isNil(displayName)) {
            querySelector.displayName = ILike(`%${displayName}%`)
        }
        if (!isNil(status)) {
            querySelector.status = In(status)
        }
        if (!isNil(externalIds)) {
            querySelector.externalId = In(externalIds)
        }
        const queryBuilder = appConnectionsRepo()
            .createQueryBuilder('app_connection')
            .leftJoinAndSelect('app_connection.owner', 'owner')
            .leftJoinAndSelect('owner.identity', 'owner_identity')
            .where(querySelector)

        // User-scoped filtering: when userId is provided, only show connections the user can access
        // USER connections: only visible to the owner (private)
        // PROJECT connections: visible if owned by user, shared with user, or legacy (no owner)
        // PLATFORM connections: always visible (admin-managed)
        if (!isNil(userId)) {
            queryBuilder.andWhere(new Brackets(qb => {
                qb.where(new Brackets(userQb => {
                    userQb.where('app_connection.scope = :userScope', { userScope: AppConnectionScope.USER })
                        .andWhere('app_connection."ownerId" = :userId', { userId })
                }))
                    .orWhere(new Brackets(projectQb => {
                        projectQb.where('app_connection.scope = :projectScope', { projectScope: AppConnectionScope.PROJECT })
                            .andWhere(new Brackets(accessQb => {
                                accessQb.where('app_connection."ownerId" = :userId', { userId })
                                    .orWhere('app_connection."sharedWithUserIds" @> ARRAY[:userId]::text[]', { userId })
                                    .orWhere('app_connection."ownerId" IS NULL')
                            }))
                    }))
                    .orWhere('app_connection.scope = :platformScope', { platformScope: AppConnectionScope.PLATFORM })
            }))
        }

        const { data, cursor } = await paginator.paginate(queryBuilder)

        const flowIdsByExternalId = await fetchFlowIdsForConnections(log, data)

        const promises = data.map(async (encryptedConnection) => {
            const apConnection: AppConnection = await appConnectionHandler(log).decryptConnection(encryptedConnection)
            const owner = mapToUserWithMetaInformation(encryptedConnection.owner)
            const flowIds = flowIdsByExternalId.get(apConnection.externalId) ?? []

            return {
                ...apConnection,
                owner,
                flowIds,
            }
        })
        const refreshConnections = await Promise.all(promises)

        return paginationHelper.createPage<AppConnection>(
            refreshConnections,
            cursor,
        )
    },
    removeSensitiveData: (
        appConnection: AppConnection | AppConnectionSchema,
    ): AppConnectionWithoutSensitiveData => {
        const { value: _, ...appConnectionWithoutSensitiveData } = appConnection
        return appConnectionWithoutSensitiveData as AppConnectionWithoutSensitiveData
    },

    async decryptAndRefreshConnection(
        encryptedAppConnection: AppConnectionSchema,
        projectId: ProjectId,
        log: FastifyBaseLogger,
    ): Promise<AppConnection | null> {
        const appConnection = await appConnectionHandler(log).decryptConnection(encryptedAppConnection)
        if (!appConnectionHandler(log).needRefresh(appConnection, log)) {
            return oauth2Util(log).removeRefreshTokenAndClientSecret(appConnection)
        }

        const refreshedConnection = await appConnectionHandler(log).lockAndRefreshConnection({ projectId, externalId: appConnection.externalId, log })
        if (isNil(refreshedConnection)) {
            return null
        }
        return oauth2Util(log).removeRefreshTokenAndClientSecret(refreshedConnection)
    },
    async deleteAllProjectConnections(projectId: string) {
        await appConnectionsRepo().delete({
            scope: AppConnectionScope.PROJECT,
            projectIds: ArrayContains([projectId]),
        })
    },
    async updateSharing(params: UpdateSharingParams): Promise<AppConnectionWithoutSensitiveData> {
        const connection = await appConnectionsRepo().findOneBy({
            id: params.id,
            platformId: params.platformId,
            ...(params.projectId ? { projectIds: ArrayContains([params.projectId]) } : {}),
        })
        if (isNil(connection)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'AppConnection',
                    entityId: params.id,
                },
            })
        }
        // Only the owner can update sharing. Connections with no owner require platform admin.
        if (isNil(connection.ownerId) || connection.ownerId !== params.userId) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Only the connection owner can manage sharing',
                },
            })
        }
        await appConnectionsRepo().update({ id: params.id }, {
            sharedWithUserIds: params.sharedWithUserIds,
        })
        const updated = await appConnectionsRepo().findOneByOrFail({ id: params.id })
        return this.removeSensitiveData(updated)
    },

    async updateScope(params: UpdateScopeParams): Promise<AppConnectionWithoutSensitiveData> {
        const connection = await appConnectionsRepo().findOneBy({
            id: params.id,
            platformId: params.platformId,
        })
        if (isNil(connection)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'AppConnection',
                    entityId: params.id,
                },
            })
        }
        // Only the owner can change scope
        if (!isNil(connection.ownerId) && connection.ownerId !== params.userId) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Only the connection owner can change visibility',
                },
            })
        }
        // Can't change PLATFORM scope (admin-managed)
        if (connection.scope === AppConnectionScope.PLATFORM) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Global connections can only be managed by platform admins',
                },
            })
        }
        await appConnectionsRepo().update({ id: params.id }, {
            scope: params.scope,
        })
        const updated = await appConnectionsRepo().findOneByOrFail({ id: params.id })
        return this.removeSensitiveData(updated)
    },

    async getOwners({ projectId, platformId }: { projectId: ProjectId, platformId: PlatformId }): Promise<AppConnectionOwners[]> {
        const platformAdmins = (await userService.getByPlatformRole(platformId, PlatformRole.ADMIN)).map(user => ({
            firstName: user.identity.firstName,
            lastName: user.identity.lastName,
            email: user.identity.email,
        }))
        const edition = system.getOrThrow(AppSystemProp.EDITION)
        if (edition === ApEdition.COMMUNITY) {
            return platformAdmins
        }
        const projectMembers = await projectMemberService(log).list({
            platformId,
            projectId,
            cursorRequest: null,
            limit: 1000,
            projectRoleId: undefined,
        })
        const projectMembersDetails = projectMembers.data.map(pm => ({
            firstName: pm.user.firstName,
            lastName: pm.user.lastName,
            email: pm.user.email,
        }))
        return [...platformAdmins, ...projectMembersDetails]
    },
})

async function assertProjectIds(projectIds: ProjectId[], platformId: string): Promise<void> {
    const filteredProjects = await projectRepo().countBy({
        id: In(projectIds),
        platformId,
    })
    if (filteredProjects !== projectIds.length) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityType: 'Project',
            },
        })
    }
}
const validateConnectionValue = async (
    params: ValidateConnectionValueParams,
    log: FastifyBaseLogger,
): Promise<AppConnectionValue> => {
    const { value, pieceName, projectId, platformId } = params

    switch (value.type) {
        case AppConnectionType.PLATFORM_OAUTH2: {
            const tokenUrl = await oauth2Util(log).getOAuth2TokenUrl({
                pieceName,
                platformId,
                props: value.props,
            })
            return oauth2Handler[value.type](log).claim({
                projectId,
                platformId,
                pieceName,
                request: {
                    grantType: OAuth2GrantType.AUTHORIZATION_CODE,
                    code: value.code,
                    tokenUrl,
                    clientId: value.client_id,
                    props: value.props,
                    authorizationMethod: value.authorization_method,
                    codeVerifier: value.code_challenge,
                    redirectUrl: value.redirect_url,
                },
            })
        }
        case AppConnectionType.CLOUD_OAUTH2: {
            const tokenUrl = await oauth2Util(log).getOAuth2TokenUrl({
                pieceName,
                platformId,
                props: value.props,
            })
            return oauth2Handler[value.type](log).claim({
                projectId,
                platformId,
                pieceName,
                request: {
                    tokenUrl,
                    grantType: OAuth2GrantType.AUTHORIZATION_CODE,
                    code: value.code,
                    props: value.props,
                    clientId: value.client_id,
                    authorizationMethod: value.authorization_method,
                    codeVerifier: value.code_challenge,
                },
            })
        }
        case AppConnectionType.OAUTH2: {
            const tokenUrl = await oauth2Util(log).getOAuth2TokenUrl({
                pieceName,
                platformId,
                props: value.props,
            })
            
            const auth = await oauth2Handler[value.type](log).claim({
                projectId,
                platformId,
                pieceName,
                request: {
                    tokenUrl,
                    code: value.code,
                    clientId: value.client_id,
                    props: value.props,
                    grantType: value.grant_type!,
                    redirectUrl: value.redirect_url,
                    clientSecret: value.client_secret,
                    authorizationMethod: value.authorization_method,
                    codeVerifier: value.code_challenge,
                    scope: value.scope,
                },
            })
            await engineValidateAuth({
                pieceName,
                projectId,
                platformId,
                auth,
            }, log)
            return auth
        }
        case AppConnectionType.NO_AUTH:
            break
        case AppConnectionType.CUSTOM_AUTH:
        case AppConnectionType.BASIC_AUTH:
        case AppConnectionType.SECRET_TEXT:
            await engineValidateAuth({
                platformId,
                pieceName,
                projectId,
                auth: value,
            }, log)
    }

    return value
}

const engineValidateAuth = async (
    params: EngineValidateAuthParams,
    log: FastifyBaseLogger,
): Promise<void> => {
    const environment = system.getOrThrow(AppSystemProp.ENVIRONMENT)
    if (environment === ApEnvironment.TESTING) {
        return
    }
    const { pieceName, auth, projectId, platformId } = params

    const pieceMetadata = await pieceMetadataService(log).getOrThrow({
        name: pieceName,
        version: undefined,
        platformId,
    })

    const engineResponse = await userInteractionWatcher(log).submitAndWaitForResponse<OperationResponse<ExecuteValidateAuthResponse>>({
        piece: await getPiecePackageWithoutArchive(log, platformId, {
            pieceName,
            pieceVersion: pieceMetadata.version,
        }),
        projectId,
        platformId,
        connectionValue: auth,
        jobType: WorkerJobType.EXECUTE_VALIDATION,
    })

    if (engineResponse.status !== EngineResponseStatus.OK) {
        log.error(
            engineResponse,
            '[AppConnectionService#engineValidateAuth] engineResponse',
        )
        throw new ActivepiecesError({
            code: ErrorCode.ENGINE_OPERATION_FAILURE,
            params: {
                message: 'Failed to run engine validate auth',
                context: engineResponse,
            },
        })
    }

    const validateAuthResult = engineResponse.result

    if (!validateAuthResult.valid) {
        throw new ActivepiecesError({
            code: ErrorCode.INVALID_APP_CONNECTION,
            params: {
                error: validateAuthResult.error,
            },
        })
    }
}

async function fetchFlowIdsForConnections(
    log: FastifyBaseLogger,
    connections: AppConnectionSchema[],
): Promise<Map<string, string[]>> {
    const allExternalIds = new Set<string>()
    const allProjectIds = new Set<string>()
    
    connections.forEach((connection) => {
        allExternalIds.add(connection.externalId)
        connection.projectIds.forEach((projectId) => {
            allProjectIds.add(projectId)
        })
    })

    if (allExternalIds.size === 0 || allProjectIds.size === 0) {
        return new Map<string, string[]>()
    }

    const flowsPage = await flowService(log).list({
        projectIds: Array.from(allProjectIds),
        cursorRequest: null,
        connectionExternalIds: Array.from(allExternalIds),
    })

    const flowIdsByExternalId = new Map<string, string[]>()
    flowsPage.data.forEach((flow) => {
        if (flow.version?.connectionIds) {
            flow.version.connectionIds.forEach((connectionExternalId) => {
                if (!flowIdsByExternalId.has(connectionExternalId)) {
                    flowIdsByExternalId.set(connectionExternalId, [])
                }
                flowIdsByExternalId.get(connectionExternalId)!.push(flow.id)
            })
        }
    })

    return flowIdsByExternalId
}

function mapToUserWithMetaInformation(owner: (User & { identity?: UserIdentity }) | null): UserWithMetaInformation | null {
    if (isNil(owner)) {
        return null
    }
    const identity = owner.identity
    if (isNil(identity)) {
        return null
    }

    return {
        id: owner.id,
        email: identity.email,
        firstName: identity.firstName,
        lastName: identity.lastName,
        platformId: owner.platformId,
        platformRole: owner.platformRole,
        status: owner.status,
        externalId: owner.externalId,
        created: owner.created,
        updated: owner.updated,
    }
}

function validatePieceVersion(pieceVersion: string): void {
    if (!semver.valid(pieceVersion)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: {
                message: 'Invalid piece version',
            },
        })
    }
}
type UpsertParams = {
    projectIds: ProjectId[]
    ownerId: string | null
    platformId: string
    scope: AppConnectionScope
    externalId: string
    value: UpsertAppConnectionRequestBody['value']
    displayName: string
    type: AppConnectionType
    status?: AppConnectionStatus
    pieceName: string
    metadata?: Metadata
    pieceVersion?: string
}

type CreateFromExternalProviderParams = {
    projectIds: ProjectId[]
    ownerId: string | null
    platformId: string
    scope: AppConnectionScope
    externalId: string
    displayName: string
    pieceName: string
    providerSlug?: string | null
    type: AppConnectionType
    value: AppConnectionValue
    metadata?: Metadata
    pieceVersion?: string
}


type GetOneByName = {
    projectId: ProjectId
    platformId: string
    externalId: string
    userId?: UserId
}

type GetOneParams = {
    projectId: ProjectId | null
    platformId: string
    id: string
}

type GetManyParams = {
    projectId: ProjectId
}

type DeleteParams = {
    projectId: ProjectId | null
    scope: AppConnectionScope
    id: AppConnectionId
    platformId: string
    userId?: UserId
}

type ValidateConnectionValueParams = {
    value: UpsertAppConnectionRequestBody['value']
    pieceName: string
    projectId: ProjectId | undefined
    platformId: string
}

type ListParams = {
    projectId: ProjectId | null
    platformId: string
    pieceName: string | undefined
    providerSlug?: string | undefined
    cursorRequest: Cursor | null
    scope: AppConnectionScope | undefined
    displayName: string | undefined
    status: AppConnectionStatus[] | undefined
    limit: number
    externalIds: string[] | undefined
    userId?: UserId
}

type UpdateSharingParams = {
    id: AppConnectionId
    projectId: ProjectId
    platformId: string
    userId: UserId
    sharedWithUserIds: string[]
}

type UpdateScopeParams = {
    id: AppConnectionId
    platformId: string
    userId: UserId
    scope: AppConnectionScope
}

type UpdateParams = {
    projectIds: ProjectId[] | null
    platformId: string
    id: AppConnectionId
    scope: AppConnectionScope
    request: {
        displayName: string
        projectIds: ProjectId[] | null
        metadata?: Metadata
    }
}

type EngineValidateAuthParams = {
    pieceName: string
    projectId: ProjectId | undefined
    platformId: string
    auth: AppConnectionValue
}

type ReplaceParams = {
    sourceAppConnectionId: AppConnectionId
    targetAppConnectionId: AppConnectionId
    projectId: ProjectId
    platformId: string
    userId: UserId
}