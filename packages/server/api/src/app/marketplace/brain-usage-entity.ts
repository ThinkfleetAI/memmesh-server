import { Brain, Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

/**
 * The revenue ledger — our own, deliberately.
 *
 * §13.5 says to attribute revenue by summing the Lago `memory.brain_calls.used`
 * meter grouped by `brain_id`. That's the right instinct for BILLING THE BUYER,
 * but it can't be the basis for PAYING THE SELLER:
 *
 *   - `trackUsage` is fire-and-forget (`void quota.trackUsage(...)`) and the
 *     Lago bridge fails soft — a Lago outage silently drops events. Under-count
 *     a buyer's invoice and you lose a little money; under-count a seller's
 *     payout and you have shorted a person.
 *   - The seeded Lago metric has no `grouped_by`, so the usage read-back can't
 *     even slice by brain today.
 *
 * So we keep our own durable count, written in the request path, and treat Lago
 * as the buyer-billing system it is. Rows are one-per-(brain, buyer, day) and
 * upserted, so a busy brain writes one row per buyer per day, not one per call.
 */
type BrainCallLedgerSchema = {
    id: string
    created: string
    updated: string
    brainId: string
    /** Denormalised so a settlement query never has to join back to `brain`. */
    sellerProjectId: string
    buyerProjectId: string
    /** UTC date (midnight) this row aggregates. */
    day: string
    calls: number
    /** Model spend burned serving these calls. Netted off the seller's payout. */
    inferenceUnits: number
    brain: Brain
}

export const BrainCallLedgerEntity = new EntitySchema<BrainCallLedgerSchema>({
    name: 'brain_call_ledger',
    columns: {
        ...BaseColumnSchemaPart,
        brainId: ApIdSchema,
        sellerProjectId: ApIdSchema,
        buyerProjectId: ApIdSchema,
        day: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        calls: {
            type: Number,
            nullable: false,
            default: 0,
        },
        inferenceUnits: {
            type: Number,
            nullable: false,
            default: 0,
        },
    },
    indices: [
        {
            // The upsert target, and the natural key of the aggregate.
            name: 'brain_call_ledger_brain_buyer_day',
            columns: ['brainId', 'buyerProjectId', 'day'],
            unique: true,
        },
        {
            // The settlement query: "everything this seller earned in [start,end)".
            name: 'brain_call_ledger_seller_day',
            columns: ['sellerProjectId', 'day'],
            unique: false,
        },
    ],
    relations: {
        brain: {
            type: 'many-to-one',
            target: 'brain',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'brainId',
                referencedColumnName: 'id',
            },
        },
    },
})

/**
 * A buyer's subscription to a single brain — what SUBSCRIPTION and HYBRID
 * pricing bill against. One active row per (brain, buyer); settlement counts the
 * rows active during the period.
 */
type BrainSubscriptionSchema = {
    id: string
    created: string
    updated: string
    brainId: string
    sellerProjectId: string
    buyerProjectId: string
    active: boolean
    canceledAt: string | null
    /** Only for brains with a monthly fee; metered-only brains have no Stripe sub. */
    stripeSubscriptionId: string | null
    brain: Brain
    project: Project
}

export const BrainSubscriptionEntity = new EntitySchema<BrainSubscriptionSchema>({
    name: 'brain_subscription',
    columns: {
        ...BaseColumnSchemaPart,
        brainId: ApIdSchema,
        sellerProjectId: ApIdSchema,
        buyerProjectId: ApIdSchema,
        active: {
            type: Boolean,
            nullable: false,
            default: true,
        },
        canceledAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        stripeSubscriptionId: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'brain_subscription_brain_buyer',
            columns: ['brainId', 'buyerProjectId'],
            unique: true,
        },
        {
            name: 'brain_subscription_seller',
            columns: ['sellerProjectId'],
            unique: false,
        },
    ],
    relations: {
        brain: {
            type: 'many-to-one',
            target: 'brain',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'brainId',
                referencedColumnName: 'id',
            },
        },
    },
})
