import { rejectedPromiseHandler } from '@activepieces/server-shared'
import { ActivepiecesError, ErrorCode, isNil, Principal, PrincipalForType, PrincipalType, WebsocketServerEvent } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Socket } from 'socket.io'
import { accessTokenManager } from '../authentication/lib/access-token-manager'
import { authenticateOrThrow } from './security/v2/authn/authenticate'
import { projectMemberService } from '../project-members/project-member.service'
import { projectService } from '../project/project-service'
import { app } from '../server'


export type WebsocketListener<T, PR extends PrincipalType.USER | PrincipalType.WORKER> = (socket: Socket) => (data: T, principal: PrincipalForType<PR>, projectId: PR extends PrincipalType.USER ? string : null, callback?: (data: unknown) => void) => Promise<void>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ListenerMap<PR extends PrincipalType.USER | PrincipalType.WORKER> = Partial<Record<WebsocketServerEvent, WebsocketListener<any, PR>>>

const listener = {
    [PrincipalType.USER]: {} as ListenerMap<PrincipalType.USER>,
    [PrincipalType.WORKER]: {} as ListenerMap<PrincipalType.WORKER>,
}

export const websocketService = {
    to: (workerId: string) => app!.io.to(workerId),
    async init(socket: Socket, log: FastifyBaseLogger): Promise<void> {
        const principal = await websocketService.verifyPrincipal(socket)
        const type = principal.type
        if (![PrincipalType.USER, PrincipalType.WORKER, PrincipalType.SERVICE].includes(type)) {
            return
        }

        // SERVICE principals (API keys) act like USER for websocket purposes
        const effectiveType = type === PrincipalType.SERVICE ? PrincipalType.USER : type
        const castedType = effectiveType as keyof typeof listener
        const projectId = socket.handshake.auth.projectId
        switch (type) {
            case PrincipalType.USER: {
                await validateProjectId({ userId: principal.id, projectId, principalPlatformId: principal.platform?.id, log })
                log.info({
                    message: 'User connected',
                    userId: principal.id,
                    projectId,
                })
                await socket.join(projectId)
                await socket.join(principal.id)
                break
            }
            case PrincipalType.SERVICE: {
                // API key auth — validate projectId belongs to the same platform
                await validateServiceProjectAccess({ principal, projectId, log })
                log.info({
                    message: 'Service (API key) connected',
                    apiKeyId: principal.id,
                    platformId: principal.platform?.id,
                    projectId,
                })
                await socket.join(projectId)
                await socket.join(principal.id)
                break
            }
            case PrincipalType.WORKER: {
                const workerId = socket.handshake.auth.workerId
                log.info({
                    message: 'Worker connected',
                    workerId,
                })
                await socket.join(workerId)
                break
            }
            default: {
                throw new ActivepiecesError({
                    code: ErrorCode.AUTHENTICATION,
                    params: {
                        message: 'Invalid principal type',
                    },
                })
            }
        }
        for (const [event, handler] of Object.entries(listener[castedType])) {
            socket.on(event, async (data, callback) => rejectedPromiseHandler(handler(socket)(data, principal, projectId, callback), log))
        }
        for (const handler of Object.values(listener[castedType][WebsocketServerEvent.CONNECT] ?? {})) {
            handler(socket)
        }
    },
    async onDisconnect(socket: Socket): Promise<void> {
        const principal = await websocketService.verifyPrincipal(socket)
        const castedType = principal.type as keyof typeof listener
        for (const handler of Object.values(listener[castedType][WebsocketServerEvent.DISCONNECT] ?? {})) {
            handler(socket)
        }
    },
    async verifyPrincipal(socket: Socket): Promise<Principal> {
        const token = socket.handshake.auth.token as string | undefined
        if (token && token.startsWith('sk-')) {
            // API key — use the same auth path as HTTP requests
            return authenticateOrThrow(`Bearer ${token}`)
        }
        // JWT token
        return accessTokenManager.verifyPrincipal(token ?? '')
    },
    addListener<T, PR extends PrincipalType.WORKER | PrincipalType.USER>(principalType: PR, event: WebsocketServerEvent, handler: WebsocketListener<T, PR>): void {
        switch (principalType) {
            case PrincipalType.USER: {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                listener[PrincipalType.USER][event] = handler as unknown as WebsocketListener<any, PrincipalType.USER>
                break
            }
            case PrincipalType.WORKER: {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                listener[PrincipalType.WORKER][event] = handler as unknown as WebsocketListener<any, PrincipalType.WORKER>
                break
            }
        }
    },
    emitWithAck<T = unknown>(event: WebsocketServerEvent, workerId: string, data?: unknown): Promise<T> {
        return app!.io.to([workerId]).timeout(4000).emitWithAck(event, data)
    },
}

const validateProjectId = async ({ userId, projectId, principalPlatformId, log }: ValidateProjectIdArgs): Promise<void> => {
    if (isNil(projectId)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: {
                message: 'Project ID is required',
            },
        })
    }

    // Platform isolation: verify project belongs to the user's platform
    if (!isNil(principalPlatformId)) {
        const projectPlatformId = await projectService.getPlatformIdCached(projectId)
        if (projectPlatformId !== principalPlatformId) {
            log.warn({
                principalPlatformId,
                projectPlatformId,
                projectId,
                userId,
            }, 'SECURITY: Cross-platform WebSocket access denied')
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Access denied: project belongs to a different platform',
                },
            })
        }
    }

    const role = await projectMemberService(log).getRole({
        projectId,
        userId,
    })

    if (isNil(role)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'User not allowed to access this project',
            },
        })
    }
}

type ValidateProjectIdArgs = {
    userId: string
    projectId?: string
    principalPlatformId?: string
    log: FastifyBaseLogger
}

const validateServiceProjectAccess = async ({ principal, projectId, log }: {
    principal: Principal
    projectId?: string
    log: FastifyBaseLogger
}): Promise<void> => {
    if (isNil(projectId)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: { message: 'Project ID is required for API key connections' },
        })
    }
    const project = await projectService.getOne(projectId)
    if (isNil(project)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Project not found' },
        })
    }
    const platformId = 'platform' in principal ? principal.platform?.id : undefined
    if (project.platformId !== platformId) {
        log.warn({ projectId, platformId, projectPlatformId: project.platformId }, 'API key platform mismatch')
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'API key does not have access to this project' },
        })
    }
}