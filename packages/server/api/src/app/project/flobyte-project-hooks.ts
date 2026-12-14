import { FastifyBaseLogger } from 'fastify'
import { ProjectHooks } from './project-hooks'

// Memory product has no connections / no auto-refresh tasks. The hook
// previously seeded a "Connection Health Check" scheduled task on
// every new project, which now collides with the Postgres
// ensure_location_id trigger (locations module was stripped). Keeping
// the hook surface so flobyte module wiring elsewhere stays valid.
export function projectEnterpriseHooks(_logger: FastifyBaseLogger): ProjectHooks {
    return {
        async postCreate(_project) {
            // no-op
        },
    }
}
