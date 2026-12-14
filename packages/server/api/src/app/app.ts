// Lord, thank you for the blessing and guidance. I pray blessing over these applications that they do your work and not the work of the enemy, I pray for the people who use these systems and that they may know you or will come to know you. Thank you for your love and grace. Amen
import { ApplicationEventName, AuthenticationEvent, ConnectionEvent, ProjectMember, ProjectRoleEvent, SigningKeyEvent, SignUpEvent } from '@activepieces/shared'
import { AppSystemProp, rejectedPromiseHandler, securityAccess } from '@activepieces/server-shared'
import { ProjectWithLimits, spreadIfDefined, UserInvitation, UserWithMetaInformation } from '@activepieces/shared'
import fastifyCookie from '@fastify/cookie'
import swagger from '@fastify/swagger'
import { createAdapter } from '@socket.io/redis-adapter'
import { FastifyInstance, FastifyRequest, HTTPMethods } from 'fastify'
import fastifySocketIO from 'fastify-socket'
import { Socket } from 'socket.io'

import { aiProviderService } from './ai/ai-provider-service'
import { aiProviderModule } from './ai/ai-provider.module'
import { authenticationModule } from './authentication/authentication.module'
import { federatedAuthnModule } from './authentication/federated-authn-module'
import { mfaController } from './authentication/mfa/mfa-controller'
import { rbacMiddleware } from './authentication/rbac-middleware'
import { rateLimitModule } from './core/security/rate-limit'
import { authenticationMiddleware } from './core/security/v2/authn/authentication-middleware'
import { authorizationMiddleware } from './core/security/v2/authz/authorization-middleware'
import { websocketService } from './core/websockets.service'
import { distributedLock, redisConnections } from './database/redis-connections'
import { fileModule } from './file/file.module'
import { flagModule } from './flags/flag.module'
// Flow canvas (restored)
import { pieceModule } from './pieces/metadata/piece-metadata-controller'
import { pieceMetadataService } from './pieces/metadata/piece-metadata-service'
import { pieceSyncService } from './pieces/piece-sync-service'
import { appConnectionModule } from './app-connection/app-connection.module'
import { folderModule } from './flows/folder/folder.module'
import { flowModule } from './flows/flow.module'
import { flowRunModule } from './flows/flow-run/flow-run-module'
import { triggerModule } from './trigger/trigger.module'
import { webhookModule } from './webhooks/webhook-module'
import { appEventRoutingModule } from './trigger/app-event-routing/app-event-routing.module'
import { workerModule } from './workers/worker-module'
import { initializeSuperAdminPlan } from './flobyte/billing/billing.service'
import { floByteBillingModule } from './flobyte/billing/billing.module'
import { floByteAiCreditsService } from './flobyte/billing/ai-credits.service'
import { floByteFeatureModule } from './flobyte/flobyte-features.module'
import { floByteProjectModule } from './flobyte/platform-projects/platform-project.module'
import { floByteProjectMemberModule } from './flobyte/project-members/project-member.module'
import { initializeDefaultProjectRoles } from './flobyte/project-roles/project-role.service'
import { domainHelper } from './helper/domain-helper'
import { openapiModule } from './helper/openapi/openapi.module'
import { system } from './helper/system/system'
import { systemJobsSchedule } from './helper/system-jobs/system-job'
import { validateEnvPropsOnStartup } from './helper/system-validator'
import { latticeModule } from './lattice/lattice-module'
import { mcpServerModule } from './mcp/mcp-module'
import { mcpOAuthModule } from './mcp-oauth/mcp-oauth-module'
import { brainModule } from './brain/brain-module'
import { knowledgeBaseModule } from './knowledge-base/knowledge-base-module'
import { secretModule } from './secret/secret-module'
import { marketplaceModule } from './marketplace/marketplace-module'
import { meshKeyModule } from './mesh-key/mesh-key-module'
import { memorySettingsModule } from './memory-settings/memory-settings-module'
import { observabilityModule } from './observability/observability-module'
import { platformModule } from './platform/platform.module'
import { projectHooks } from './project/project-hooks'
import { projectEnterpriseHooks } from './project/flobyte-project-hooks'
import { enterpriseFlagsHooks } from './flags/flobyte-flags.hooks'
import { flagHooks } from './flags/flags.hooks'
import { providerModule } from './provider/provider.module'
import { memoryHousekeepingModule } from './chatbot/agent-memory/memory-housekeeping-module'
import { memoryIngestQueue } from './chatbot/agent-memory/memory-ingest-queue'
import { memoryRoutesModule } from './chatbot/agent-memory/memory-routes-module'
import { licenseController } from './license/license-controller'
import { lagoWebhookController } from './license/lago-webhook-controller'
import { licenseReconcileModule } from './license/license-reconcile-module'
import { engineTelemetryController } from './telemetry/engine-telemetry-controller'
import { scheduledTaskModule } from './scheduled-task/scheduled-task-module'
import { scheduledTaskService } from './scheduled-task/scheduled-task-service'
import { invitationModule } from './user-invitations/user-invitation.module'
import { userBadgeModule } from './user/badges/badge-module'
import { platformUserModule } from './user/platform/platform-user-module'
import { complianceModule } from './compliance/compliance-module'
import { userModule } from './user/user.module'
import { registerAllSystemJobHandlers } from './helper/system-jobs/register-system-job-handlers'

export const setupApp = async (app: FastifyInstance): Promise<FastifyInstance> => {

    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, async (_request: FastifyRequest, payload: unknown) => {
        return payload as Buffer
    })

    await app.register(swagger, {
        hideUntagged: true,
        openapi: {
            servers: [
                {
                    url: '/api',
                    description: 'API Server',
                },
            ],
            components: {
                securitySchemes: {
                    apiKey: {
                        type: 'http',
                        description: 'Use your api key generated from the admin console',
                        scheme: 'bearer',
                    },
                },
                schemas: {
                    [ApplicationEventName.CONNECTION_UPSERTED]: ConnectionEvent,
                    [ApplicationEventName.CONNECTION_DELETED]: ConnectionEvent,
                    [ApplicationEventName.USER_SIGNED_UP]: SignUpEvent,
                    [ApplicationEventName.USER_SIGNED_IN]: AuthenticationEvent,
                    [ApplicationEventName.USER_PASSWORD_RESET]: AuthenticationEvent,
                    [ApplicationEventName.USER_EMAIL_VERIFIED]: AuthenticationEvent,
                    [ApplicationEventName.SIGNING_KEY_CREATED]: SigningKeyEvent,
                    [ApplicationEventName.PROJECT_ROLE_CREATED]: ProjectRoleEvent,
                    'user': UserWithMetaInformation,
                    'user-invitation': UserInvitation,
                    'project-member': ProjectMember,
                    project: ProjectWithLimits,
                },
            },
            info: {
                title: 'memory.thinkfleet.ai API',
                version: '0.1.0',
            },
            externalDocs: {
                url: '',
                description: 'Find more info here',
            },
        },
    })

    await app.register(fastifyCookie)
    await app.register(rateLimitModule)

    app.addHook('onResponse', async (request, reply) => {
        reply.header('x-request-id', request.id)
    })
    app.addHook('onRequest', async (request, reply) => {
        const route = app.hasRoute({
            method: request.method as HTTPMethods,
            url: request.routeOptions.url!,
        })
        if (!route) {
            return reply.code(404).send({
                statusCode: 404,
                error: 'Not Found',
                message: 'Route not found',
            })
        }
    })

    app.addHook('preHandler', authenticationMiddleware)
    app.addHook('preHandler', authorizationMiddleware)
    app.addHook('preHandler', rbacMiddleware)

    await systemJobsSchedule(app.log).init()
    // Async memory-ingest queue: producer starts everywhere, worker drains
    // only where AP_MEMORY_INGEST_WORKER_ENABLED=true (the memory-predict tier).
    await memoryIngestQueue.init(app.log)

    // Auth + identity
    await app.register(authenticationModule)
    await app.register(federatedAuthnModule)
    await app.register(mfaController, { prefix: '/v1/mfa' })

    // Core
    await app.register(fileModule)
    await app.register(flagModule)
    await app.register(openapiModule)

    // Flow canvas (restored) — gated OFF by default so merging can't change boot
    // behavior. Set FLOW_CANVAS_ENABLED=true (in QA first) to register the flow
    // API + worker. The worker eagerly inits BullMQ/Redis, so this is a real boot
    // dependency; keep it off until verified in an environment with Redis.
    if (process.env.FLOW_CANVAS_ENABLED === 'true') {
        // pieces + connections first, then flows/triggers/webhooks/worker
        await app.register(pieceModule)
        await app.register(appConnectionModule)
        await app.register(folderModule)
        await app.register(flowModule)
        await app.register(flowRunModule)
        await app.register(triggerModule)
        await app.register(webhookModule)
        await app.register(appEventRoutingModule)
        await app.register(workerModule)
        // Initialize the piece-metadata LRU cache. This setup() call site was
        // stripped; without it pieceCache.getList() reads an undefined cache
        // ("Cannot read properties of undefined (reading 'get')") and no pieces
        // load. PIECES_CACHE_MAX_ENTRIES defaults to 1000.
        await pieceMetadataService(app.log).setup()
        // Sync the official ActivePieces catalog from the cloud registry into the
        // DB (PIECES_SYNC_MODE=OFFICIAL_AUTO by default). This setup() call site
        // was stripped too; without it only dev pieces (AP_DEV_PIECES) load and
        // the builder shows almost no step pieces. Registers the hourly
        // PIECES_SYNC job + kicks an initial background sync from cloud.activepieces.com.
        await pieceSyncService(app.log).setup()
    }

    // Platform / project / user
    await app.register(platformModule)
    // projectModule's GET /v1/projects/:id collides with floByteProjectModule's
    // version (registered below in the flobyte block). We use the flobyte one.
    await app.register(userModule)
    await app.register(userBadgeModule)
    await app.register(platformUserModule)
    await app.register(complianceModule)
    await app.register(invitationModule)

    // Provider registry (Cognito + OAuth metadata)
    await app.register(providerModule)

    // Memory product surface
    await app.register(memoryHousekeepingModule)
    await app.register(memoryRoutesModule)
    await app.register(licenseController, { prefix: '/v1/license' })
    await app.register(lagoWebhookController, { prefix: '/v1/lago-webhook' })
    await app.register(licenseReconcileModule)
    await app.register(engineTelemetryController, { prefix: '/v1/telemetry' })
    await app.register(latticeModule)
    await app.register(mcpServerModule)
    await app.register(mcpOAuthModule)
    await app.register(brainModule)
    await app.register(knowledgeBaseModule)
    await app.register(secretModule)
    await app.register(meshKeyModule)
    await app.register(marketplaceModule)
    await app.register(memorySettingsModule)
    await app.register(scheduledTaskModule)

    // AI providers (Anthropic/OpenAI keys per platform)
    await aiProviderService(app.log).setup()
    await app.register(aiProviderModule)

    // Billing (Lago) + flobyte features
    await app.register(floByteProjectModule)
    await floByteAiCreditsService(app.log).init()
    await app.register(floByteBillingModule)
    await app.register(floByteProjectMemberModule)
    await app.register(floByteFeatureModule)
    await initializeSuperAdminPlan(app.log)
    await initializeDefaultProjectRoles(app.log)
    projectHooks.set(projectEnterpriseHooks)
    // Without this the /v1/flags endpoint returns the bare default
    // flag set — no IS_SUPER_ADMIN, no platform plan flags. That's
    // why super-admin gated UI (License menu) never appeared.
    flagHooks.set(enterpriseFlagsHooks)

    // Observability
    await app.register(observabilityModule)

    // System job handlers (registers the memory-relevant handlers; the
    // register helper itself was trimmed in Phase 0h to drop handlers
    // for stripped modules.)
    registerAllSystemJobHandlers(app.log, app.io)

    await scheduledTaskService(app.log).initAllSchedules()

    // OAuth redirect helper (for Cognito hosted UI / OAuth popup flows).
    // Public by design: it only hands the code to the opener window on OUR
    // origin. The code is attacker-controlled input, so it is embedded as a JSON
    // string literal (with `<` escaped) — encodeURIComponent alone leaves `'`
    // unescaped, which allowed breaking out of the script string (reflected XSS).
    app.get(
        '/redirect',
        { config: { security: securityAccess.public() } },
        async (
            request: FastifyRequest<{ Querystring: { code: string } }>,
            reply,
        ) => {
            const params = { code: request.query.code }
            if (!params.code || typeof params.code !== 'string') {
                return reply.send('The code is missing in url')
            }
            const toScriptLiteral = (value: string): string => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
            const targetOrigin = await domainHelper.getPublicUrl({ path: '' })
            return reply
                .type('text/html')
                .send(
                    `<script>if(window.opener){window.opener.postMessage({ 'code': ${toScriptLiteral(params.code)} },${toScriptLiteral(targetOrigin)})}</script> <html>Redirect succuesfully, this window should close now</html>`,
                )
        },
    )

    const wsCorsOrigin = system.get(AppSystemProp.CORS_ALLOWED_ORIGINS)
    await app.register(fastifySocketIO, {
        cors: {
            origin: !wsCorsOrigin || wsCorsOrigin === '*' ? true : wsCorsOrigin.split(',').map((o) => o.trim()),
        },
        maxHttpBufferSize: 1e8,
        ...spreadIfDefined('adapter', await getAdapter()),
        transports: ['websocket'],
    })
    app.io.use((socket: Socket, next: (err?: Error) => void) => {
        websocketService
            .verifyPrincipal(socket)
            .then(() => next())
            .catch(() => next(new Error('Authentication error')))
    })
    app.io.on('connection', (socket: Socket) => rejectedPromiseHandler(websocketService.init(socket, app.log), app.log))
    app.io.on('disconnect', (socket: Socket) => rejectedPromiseHandler(websocketService.onDisconnect(socket), app.log))

    await validateEnvPropsOnStartup(app.log)

    app.addHook('onClose', async () => {
        app.log.info('Shutting down')
        await systemJobsSchedule(app.log).close()
        await memoryIngestQueue.close()
        await redisConnections.destroy()
        await distributedLock(app.log).destroy()
    })

    return app
}

async function getAdapter() {
    const redisConnectionInstance = await redisConnections.useExisting()
    const sub = redisConnectionInstance.duplicate()
    const pub = redisConnectionInstance.duplicate()
    return createAdapter(pub, sub, {
        requestsTimeout: 30000,
    })
}

export async function appPostBoot(app: FastifyInstance): Promise<void> {
    app.log.info({
        url: await domainHelper.getPublicApiUrl({ path: '' }),
    }, 'memory.thinkfleet.ai API started')
}
