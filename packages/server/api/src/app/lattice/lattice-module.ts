import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { latticeController } from './lattice-controller'
import { latticeMetricsController } from './lattice-metrics-controller'

/**
 * Lattice — pattern-intelligence module.
 *
 * Plugs into the existing chatbot infrastructure (memory items as the
 * pattern store, contact events as the trigger surface, engagement
 * rules as the dispatcher).
 *
 * The module is gated on the same agentsEnabled / chatbotsEnabled
 * platform plan flag as the chatbot module — Lattice is meaningless
 * without the engagement-rule infrastructure it feeds.
 *
 * Two controllers register under different prefixes:
 *  - latticeController        — project-scoped operator/agent surface
 *                                under /v1/projects/:projectId/lattice
 *  - latticeMetricsController — Prometheus scrape endpoint at root
 *                                /lattice/metrics, protected by the
 *                                AP_LATTICE_METRICS_TOKEN scrape token
 *                                (disabled / 404 when unset)
 */
export const latticeModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(latticeController, { prefix: '/v1/projects/:projectId/lattice' })
    await app.register(latticeMetricsController)
}
