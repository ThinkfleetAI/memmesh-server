import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { FastifyBaseLogger } from 'fastify'
import { floByteApiKeyController } from './api-keys/api-key.controller'
import { floByteApiKeyProjectController } from './api-keys/project-api-key.controller'
import { floByteSigningKeyController } from './signing-keys/signing-key.controller'
import { floByteProjectRoleController } from './project-roles/project-role.controller'
import { floByteAuditEventController } from './audit-logs/audit-event.controller'
import { floByteAuditEventService } from './audit-logs/audit-event.service'
import { floByteEventStreamingController } from './event-streaming/event-streaming.controller'
import { floByteEventStreamingService } from './event-streaming/event-streaming.service'

export const floByteFeatureModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(floByteApiKeyController, { prefix: '/v1/api-keys' })
    await app.register(floByteApiKeyProjectController, {
        prefix: '/v1/projects/:projectId/api-keys',
    })
    await app.register(floByteSigningKeyController, { prefix: '/v1/signing-keys' })
    await app.register(floByteProjectRoleController, { prefix: '/v1/project-roles' })
    await app.register(floByteAuditEventController, { prefix: '/v1/audit-events' })
    await app.register(floByteEventStreamingController, { prefix: '/v1/event-destinations' })

    floByteAuditEventService.setup()
    floByteEventStreamingService.setup(app.log)
}

export async function setupFloByteFeatures(_log: FastifyBaseLogger): Promise<void> {
    // Hook for post-init work; intentionally empty.
}
