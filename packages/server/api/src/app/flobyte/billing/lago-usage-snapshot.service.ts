import { FastifyBaseLogger } from 'fastify'

/**
 * Lago usage snapshot — stubbed in memory-thinkfleet.
 *
 * In activepieces-main 3 / internal-app this fires hourly Lago usage
 * events for active flows + phone numbers + AI credits. Memory-
 * thinkfleet doesn't have flows or phone numbers, and AI credit
 * billing is gated to product-server platforms. So this is a no-op
 * until usage metrics that matter for memory billing land.
 *
 * Real implementation in the reference repo:
 *   activepieces-main 3/packages/server/api/src/app/flobyte/billing/
 *     lago-usage-snapshot.service.ts
 */
export async function runLagoUsageSnapshot(_log: FastifyBaseLogger): Promise<void> {
    return
}
