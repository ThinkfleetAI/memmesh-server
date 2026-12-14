import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../database/database-connection'

/**
 * Records brain consumption for revenue attribution (MR-14).
 *
 * Called on every billable brain tools/call. Two properties matter:
 *
 *   1. It must not slow the call down measurably — so it's an upsert into a
 *      per-(brain, buyer, day) aggregate row, not an insert per call. A brain
 *      serving a million calls a day writes one row per buyer, not a million.
 *   2. It must not silently lose calls — this is the seller's paycheck. Unlike
 *      the Lago telemetry path, a failure here is logged loudly.
 */
export const brainUsageService = (log: FastifyBaseLogger) => ({
    async recordCall(args: {
        brainId: string
        sellerProjectId: string
        buyerProjectId: string
        /** Model spend this call burned (0 for non-LLM tools). Netted off the payout. */
        inferenceUnits?: number
    }): Promise<void> {
        const { brainId, sellerProjectId, buyerProjectId } = args
        const unitsDelta = args.inferenceUnits ?? 0
        try {
            // ON CONFLICT on the natural key → increment. Atomic; no read-modify-write
            // race between concurrent calls to the same brain.
            await databaseConnection().query(
                `INSERT INTO "brain_call_ledger"
                    ("id", "brainId", "sellerProjectId", "buyerProjectId", "day", "calls", "inferenceUnits")
                 VALUES ($1, $2, $3, $4, date_trunc('day', now() AT TIME ZONE 'utc'), 1, $5)
                 ON CONFLICT ("brainId", "buyerProjectId", "day")
                 DO UPDATE SET "calls" = "brain_call_ledger"."calls" + 1,
                               "inferenceUnits" = "brain_call_ledger"."inferenceUnits" + $5,
                               "updated" = now()`,
                [apId(), brainId, sellerProjectId, buyerProjectId, unitsDelta],
            )
        }
        catch (err) {
            // Do NOT fail the buyer's call over a bookkeeping write — but this is
            // money, so make it loud enough to alert on.
            log.error(
                { err, brainId, sellerProjectId, buyerProjectId },
                'FAILED to record brain call for revenue attribution — seller may be under-paid',
            )
        }
    },

    /**
     * Calls per brain for a seller over [start, end). The settlement job's
     * source of truth.
     */
    async callsBySellerBrain(args: {
        sellerProjectId: string
        periodStart: Date
        periodEnd: Date
    }): Promise<{ brainId: string, calls: number, inferenceUnits: number }[]> {
        const rows = await databaseConnection().query(
            `SELECT "brainId", SUM("calls")::int AS calls, SUM("inferenceUnits")::int AS "inferenceUnits"
             FROM "brain_call_ledger"
             WHERE "sellerProjectId" = $1 AND "day" >= $2 AND "day" < $3
             GROUP BY "brainId"`,
            [args.sellerProjectId, args.periodStart, args.periodEnd],
        )
        return rows.map((r: { brainId: string, calls: number, inferenceUnits: number }) => ({
            brainId: r.brainId,
            calls: Number(r.calls),
            inferenceUnits: Number(r.inferenceUnits ?? 0),
        }))
    },

    /** Active subscription counts per brain for a seller. */
    async subscriptionsBySellerBrain(sellerProjectId: string): Promise<{ brainId: string, subscriptions: number }[]> {
        const rows = await databaseConnection().query(
            `SELECT "brainId", COUNT(*)::int AS subscriptions
             FROM "brain_subscription"
             WHERE "sellerProjectId" = $1 AND "active" = true
             GROUP BY "brainId"`,
            [sellerProjectId],
        )
        return rows.map((r: { brainId: string, subscriptions: number }) => ({
            brainId: r.brainId,
            subscriptions: Number(r.subscriptions),
        }))
    },

    /** Every project that earned anything in the period — the settlement work-list. */
    async sellersWithActivity(periodStart: Date, periodEnd: Date): Promise<string[]> {
        const rows = await databaseConnection().query(
            `SELECT DISTINCT "sellerProjectId" FROM "brain_call_ledger"
             WHERE "day" >= $1 AND "day" < $2
             UNION
             SELECT DISTINCT "sellerProjectId" FROM "brain_subscription" WHERE "active" = true`,
            [periodStart, periodEnd],
        )
        return rows.map((r: { sellerProjectId: string }) => r.sellerProjectId)
    },
})
