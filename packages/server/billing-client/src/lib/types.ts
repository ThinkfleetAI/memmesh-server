import { Static, Type } from '@sinclair/typebox'

// ============================================================
// Common
// ============================================================

export const LagoTimestamp = Type.String({ format: 'date-time' })

export const LagoMetadata = Type.Array(Type.Object({
    key: Type.String(),
    value: Type.String(),
}))

// ============================================================
// Customer
// ============================================================

export const LagoCustomer = Type.Object({
    lago_id: Type.String(),
    external_id: Type.String(),
    name: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    email: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    currency: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    created_at: LagoTimestamp,
})
export type LagoCustomer = Static<typeof LagoCustomer>

export const CreateCustomerRequest = Type.Object({
    external_id: Type.String(),
    name: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    currency: Type.Optional(Type.String()),
    timezone: Type.Optional(Type.String()),
    /** Lago Billing Entity sub-org code (e.g. 'engageit', 'thinkfleet-memory').
     *  Isolates customers/subscriptions/invoices/taxes per brand under one
     *  Lago organization. Required for multi-product orgs; omit for the
     *  default entity. */
    billing_entity_code: Type.Optional(Type.String()),
    billing_configuration: Type.Optional(Type.Object({
        payment_provider: Type.Optional(Type.String()),
        payment_provider_code: Type.Optional(Type.String()),
        provider_customer_id: Type.Optional(Type.String()),
        sync_with_provider: Type.Optional(Type.Boolean()),
    })),
})
export type CreateCustomerRequest = Static<typeof CreateCustomerRequest>

// ============================================================
// Subscription
// ============================================================

export const LagoSubscription = Type.Object({
    lago_id: Type.String(),
    external_id: Type.String(),
    external_customer_id: Type.String(),
    plan_code: Type.String(),
    status: Type.Union([
        Type.Literal('pending'),
        Type.Literal('active'),
        Type.Literal('terminated'),
        Type.Literal('canceled'),
    ]),
    billing_time: Type.Optional(Type.String()),
    started_at: Type.Optional(Type.Union([LagoTimestamp, Type.Null()])),
    terminated_at: Type.Optional(Type.Union([LagoTimestamp, Type.Null()])),
    created_at: LagoTimestamp,
})
export type LagoSubscription = Static<typeof LagoSubscription>

export const CreateSubscriptionRequest = Type.Object({
    external_customer_id: Type.String(),
    plan_code: Type.String(),
    external_id: Type.String(),
    billing_time: Type.Optional(Type.Union([
        Type.Literal('calendar'),
        Type.Literal('anniversary'),
    ])),
    subscription_at: Type.Optional(Type.String()),
})
export type CreateSubscriptionRequest = Static<typeof CreateSubscriptionRequest>

// ============================================================
// Entitlement
// ============================================================

export const EntitlementPrivilege = Type.Object({
    code: Type.String(),
    name: Type.String(),
    value_type: Type.String(),
    value: Type.Optional(Type.Union([Type.Number(), Type.String(), Type.Boolean()])),
    config: Type.Optional(Type.Object({})),
})
export type EntitlementPrivilege = Static<typeof EntitlementPrivilege>

export const Entitlement = Type.Object({
    code: Type.String(),
    name: Type.String(),
    description: Type.Optional(Type.String()),
    privileges: Type.Array(EntitlementPrivilege),
})
export type Entitlement = Static<typeof Entitlement>

// ============================================================
// Event (usage reporting)
// ============================================================

export const UsageEventRequest = Type.Object({
    transaction_id: Type.String(),
    code: Type.String(),
    external_subscription_id: Type.Optional(Type.String()),
    external_customer_id: Type.Optional(Type.String()),
    timestamp: Type.Optional(Type.Number()),
    properties: Type.Optional(Type.Record(Type.String(), Type.Union([
        Type.String(), Type.Number(), Type.Boolean(),
    ]))),
})
export type UsageEventRequest = Static<typeof UsageEventRequest>

// ============================================================
// Wallet
// ============================================================

export const LagoWallet = Type.Object({
    lago_id: Type.String(),
    external_customer_id: Type.String(),
    name: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    status: Type.Union([Type.Literal('active'), Type.Literal('terminated')]),
    currency: Type.String(),
    rate_amount: Type.String(),
    credits_balance: Type.String(),
    balance_cents: Type.Number(),
    consumed_credits: Type.String(),
    created_at: LagoTimestamp,
})
export type LagoWallet = Static<typeof LagoWallet>

export const CreateWalletRequest = Type.Object({
    external_customer_id: Type.String(),
    rate_amount: Type.String(),
    currency: Type.String(),
    name: Type.Optional(Type.String()),
    paid_credits: Type.Optional(Type.String()),
    granted_credits: Type.Optional(Type.String()),
    expiration_at: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    recurring_transaction_rules: Type.Optional(Type.Array(Type.Object({
        trigger: Type.Union([Type.Literal('interval'), Type.Literal('threshold')]),
        threshold_credits: Type.Optional(Type.String()),
        paid_credits: Type.String(),
        granted_credits: Type.Optional(Type.String()),
        method: Type.Optional(Type.Union([Type.Literal('fixed'), Type.Literal('target')])),
        interval: Type.Optional(Type.Union([
            Type.Literal('weekly'), Type.Literal('monthly'),
            Type.Literal('quarterly'), Type.Literal('yearly'),
        ])),
    }))),
})
export type CreateWalletRequest = Static<typeof CreateWalletRequest>

export const WalletTopUpRequest = Type.Object({
    wallet_id: Type.String(),
    paid_credits: Type.String(),
    granted_credits: Type.Optional(Type.String()),
    metadata: Type.Optional(LagoMetadata),
})
export type WalletTopUpRequest = Static<typeof WalletTopUpRequest>

// ============================================================
// Plan (read-only — plans are managed in Lago directly)
// ============================================================

export const LagoPlan = Type.Object({
    lago_id: Type.String(),
    code: Type.String(),
    name: Type.String(),
    description: Type.Optional(Type.String()),
    interval: Type.Union([
        Type.Literal('weekly'), Type.Literal('monthly'),
        Type.Literal('quarterly'), Type.Literal('yearly'),
    ]),
    amount_cents: Type.Number(),
    amount_currency: Type.String(),
    trial_period: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
    pay_in_advance: Type.Boolean(),
    entitlements: Type.Optional(Type.Array(Entitlement)),
})
export type LagoPlan = Static<typeof LagoPlan>
