import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { ApId, Permission, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateMemorySettingsRequest } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { MemoryFeature } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { memorySettingsService } from './memory-settings.service'

export const memorySettingsController: FastifyPluginAsyncTypebox = async (app) => {
    // Reads are open to any project reader — the Tuning page shows the current
    // values (and the engine defaults behind them) on every plan.
    app.get('/', GetSettingsRoute, async (req) => {
        return memorySettingsService.get(req.params.projectId)
    })

    // Writes require the memory.tuning entitlement (Pro and up). Same gate as
    // PUT /admin/memory/retrieval-weights — both are "fine-tune the engine".
    app.put('/', UpdateSettingsRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.TUNING)
        return memorySettingsService.set(req.params.projectId, req.body)
    })
}

const GetSettingsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-settings'],
        description: 'Get the project memory/prediction fine-tuning defaults',
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const UpdateSettingsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-settings'],
        description: 'Save the project memory/prediction fine-tuning defaults',
        params: Type.Object({ projectId: ApId }),
        body: UpdateMemorySettingsRequest,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}
