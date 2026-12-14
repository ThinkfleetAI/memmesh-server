import { createHash, timingSafeEqual } from 'node:crypto'
import { securityAccess } from '@activepieces/server-shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { renderLatticeMetrics } from './lattice-metrics'

/**
 * Lattice — Prometheus scrape endpoint.
 *
 * Mounted at the root namespace (not under /v1/projects/...) because
 * Prometheus scrape jobs target stable per-pod paths, not per-project
 * URLs.
 *
 * AUTH: this path is reachable from the internet through the frontend's
 * `/api` proxy, and the metrics are process-wide (not tenant-scoped), so it
 * must not be anonymous. It is protected by a dedicated scrape token:
 *
 *   - `AP_LATTICE_METRICS_TOKEN` unset  -> 404 (endpoint disabled; default)
 *   - set                               -> requires `Authorization: Bearer <token>`
 *
 * A static scrape token is what Prometheus / Alloy / the OTel Collector
 * support natively (`authorization: { credentials_file: ... }`), unlike a
 * user session. The route is declared `public` only so the generic auth
 * pipeline does not try to parse the scrape token as a user JWT; the
 * handler below performs the check.
 *
 * Sample scrape config:
 *
 *   scrape_configs:
 *     - job_name: 'memory-lattice'
 *       metrics_path: /lattice/metrics
 *       authorization:
 *         credentials_file: /etc/prometheus/secrets/lattice-metrics-token
 *       kubernetes_sd_configs:
 *         - role: pod
 *           namespaces: { names: [memory-prod] }
 *       relabel_configs:
 *         - source_labels: [__meta_kubernetes_pod_label_component]
 *           action: keep
 *           regex: api
 */
export const latticeMetricsController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/lattice/metrics', {
        config: {
            security: securityAccess.public(),
        },
        schema: {
            tags: ['lattice'],
            description: 'Prometheus-format scrape endpoint for Lattice metrics (requires the scrape token).',
            hide: true, // Don't pollute the Swagger UI; this is for scrapers only.
        },
    }, async (req, reply) => {
        const expected = process.env.AP_LATTICE_METRICS_TOKEN
        if (!expected) {
            return reply.status(404).send({ statusCode: 404, error: 'Not Found', message: 'Route not found' })
        }
        if (!isAuthorizedScrape(req.headers['authorization'], expected)) {
            return reply.status(401).header('www-authenticate', 'Bearer').send({ statusCode: 401, error: 'Unauthorized' })
        }
        void reply.header('content-type', 'text/plain; version=0.0.4; charset=utf-8')
        return renderLatticeMetrics()
    })
}

export function isAuthorizedScrape(header: string | string[] | undefined, expected: string): boolean {
    const value = Array.isArray(header) ? header[0] : header
    if (typeof value !== 'string') {
        return false
    }
    const match = value.match(/^Bearer\s+(.+)$/i)
    if (!match) {
        return false
    }
    // Hash both sides so the comparison is constant-time regardless of length.
    const a = createHash('sha256').update(match[1]).digest()
    const b = createHash('sha256').update(expected).digest()
    return timingSafeEqual(a, b)
}
