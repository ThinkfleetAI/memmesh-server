import { BrainCharge, MarketplaceSettings, Payout, Project, SellerAccount } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

/**
 * Marketplace economics, as a single row (id = MARKETPLACE_SETTINGS_SINGLETON_ID).
 * A table rather than an env var because super-admin edits the take rate from
 * the console, and a deploy shouldn't be the mechanism for a pricing change.
 */
export const MarketplaceSettingsEntity = new EntitySchema<MarketplaceSettings>({
    name: 'marketplace_settings',
    columns: {
        ...BaseColumnSchemaPart,
        takeRateBps: {
            type: Number,
            nullable: false,
        },
        minPayoutCents: {
            type: Number,
            nullable: false,
        },
        payoutsEnabled: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        currency: {
            type: String,
            nullable: false,
            default: 'usd',
        },
        inferenceCostPerUnitMicros: {
            type: Number,
            nullable: false,
            default: 0,
        },
        minPricePerCallMicros: {
            type: Number,
            nullable: false,
            default: 0,
        },
    },
})

type SellerAccountSchema = SellerAccount & { project: Project }

export const SellerAccountEntity = new EntitySchema<SellerAccountSchema>({
    name: 'seller_account',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        stripeAccountId: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        chargesEnabled: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        payoutsEnabled: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        detailsSubmitted: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        country: {
            type: String,
            nullable: true,
        },
        pendingBalanceCents: {
            type: Number,
            nullable: false,
            default: 0,
        },
        lifetimePaidCents: {
            type: Number,
            nullable: false,
            default: 0,
        },
    },
    indices: [
        {
            // One seller account per project.
            name: 'seller_account_project_id',
            columns: ['projectId'],
            unique: true,
        },
        {
            // The Connect webhook arrives keyed by Stripe account id, not ours.
            name: 'seller_account_stripe_account_id',
            columns: ['stripeAccountId'],
            unique: true,
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})

type PayoutSchema = Payout & { project: Project }

export const PayoutEntity = new EntitySchema<PayoutSchema>({
    name: 'payout',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        periodStart: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        periodEnd: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        grossCents: {
            type: Number,
            nullable: false,
        },
        platformFeeCents: {
            type: Number,
            nullable: false,
        },
        netCents: {
            type: Number,
            nullable: false,
        },
        inferenceCostCents: {
            type: Number,
            nullable: false,
            default: 0,
        },
        takeRateBps: {
            type: Number,
            nullable: false,
        },
        currency: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        stripeTransferId: {
            type: String,
            nullable: true,
        },
        failureReason: {
            type: String,
            nullable: true,
        },
        lineItems: {
            type: 'jsonb',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'payout_project_id',
            columns: ['projectId'],
            unique: false,
        },
        {
            // Idempotency: one settlement per seller per period. The settlement
            // job relies on this to be safely re-runnable — a duplicate insert
            // must fail loudly rather than pay a seller twice.
            name: 'payout_project_id_period_start',
            columns: ['projectId', 'periodStart'],
            unique: true,
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})

type BrainChargeSchema = BrainCharge & { project: Project }

/**
 * What a BUYER owes for a period's metered brain usage — the mirror of `payout`.
 * Both are computed from the same `brain_call_ledger`, so the books balance by
 * construction: we never pay a seller for a call we didn't bill a buyer for.
 */
export const BrainChargeEntity = new EntitySchema<BrainChargeSchema>({
    name: 'brain_charge',
    columns: {
        ...BaseColumnSchemaPart,
        buyerProjectId: ApIdSchema,
        periodStart: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        periodEnd: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        grossCents: {
            type: Number,
            nullable: false,
        },
        currency: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        stripeInvoiceId: {
            type: String,
            nullable: true,
        },
        failureReason: {
            type: String,
            nullable: true,
        },
        lineItems: {
            type: 'jsonb',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'brain_charge_buyer_project_id',
            columns: ['buyerProjectId'],
            unique: false,
        },
        {
            // Idempotency: one charge per buyer per period — a settlement re-run
            // must not double-bill.
            name: 'brain_charge_buyer_period',
            columns: ['buyerProjectId', 'periodStart'],
            unique: true,
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'buyerProjectId',
                referencedColumnName: 'id',
            },
        },
    },
})
