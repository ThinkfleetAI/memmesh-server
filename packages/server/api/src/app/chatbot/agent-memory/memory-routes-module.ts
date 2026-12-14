import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { adminMemoryController } from './admin-memory-controller'
import { autoBrainController } from './auto-brain-controller'
import { memoryAlertController } from './memory-alert-controller'
import { memoryBillingController } from './billing/memory-billing-controller'
import { memoryPlatformUsageController } from './billing/memory-platform-usage-controller'
import { memoryComplianceController } from './memory-compliance-controller'
import { memoryEventController } from './memory-event-controller'
import { memoryExportController } from './memory-export-controller'
import { memoryIntelligenceController } from './memory-intelligence-controller'
import { memorySyncBindController } from './memory-sync-bind-controller'
import { memoryTypedController } from './memory-typed-controller'
import { memorySyncController } from './memory-sync-controller'
import { projectCompliancePackController } from './project-compliance-pack-controller'
import { projectMemoryController } from './project-memory-controller'

// memory.thinkfleet.ai HTTP route surface.
//
// The chatbot module was stripped in this product, which took the
// agent-scoped /chatbots/:chatbotId/memory routes with it (there are
// no chatbots here). Only the project and admin surfaces stay —
// they're the surfaces the AdminMemoryPage + SDK use.
//
// Sync routes are mounted in two places because bind is
// platform-scoped (no projectId in URL) while push/pull are
// project-scoped.
export const memoryRoutesModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(projectMemoryController, { prefix: '/v1/projects/:projectId/memory' })
    await app.register(adminMemoryController, { prefix: '/v1/projects/:projectId/admin/memory' })
    await app.register(autoBrainController, { prefix: '/v1/projects/:projectId/auto-brain' })
    await app.register(memoryEventController, { prefix: '/v1/projects/:projectId/memory-events' })
    await app.register(memoryExportController, { prefix: '/v1/projects/:projectId/memory-exports' })
    await app.register(memoryIntelligenceController, { prefix: '/v1/projects/:projectId/memory-intelligence' })
    await app.register(memoryTypedController, { prefix: '/v1/projects/:projectId/memory-typed' })
    await app.register(memoryAlertController, { prefix: '/v1/projects/:projectId/memory-alerts' })
    await app.register(memoryComplianceController, { prefix: '/v1/projects/:projectId/memory-compliance' })
    await app.register(projectCompliancePackController, { prefix: '/v1/projects/:projectId/memory-compliance-packs' })
    await app.register(memorySyncController, { prefix: '/v1/projects/:projectId/memory/sync' })
    await app.register(memorySyncBindController, { prefix: '/v1/memory/sync' })
    await app.register(memoryBillingController, { prefix: '/v1/memory-billing' })
    // Platform-admin usage dashboard: GET /v1/memory/platform/usage
    await app.register(memoryPlatformUsageController, { prefix: '/v1/memory/platform' })
}
