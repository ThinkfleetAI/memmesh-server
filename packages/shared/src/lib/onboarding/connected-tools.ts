import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common/base-model'

/**
 * Unified "what's connected to my project?" surface. The the platform
 * platform has 6+ different connection types living in 6+ different
 * tables and 6+ different UI pages today — operators have no single
 * place to see overall connection health.
 *
 * This shape is the normalized projection across all of them. Read-
 * only: the operator clicks `detailHref` to manage individual rows
 * via the existing per-domain pages (sending-domain settings, phone-
 * numbers, commerce-connections, etc.).
 */
export enum ConnectedToolCategory {
    /** Commerce platforms — Shopify / WooCommerce / BigCommerce / Square. */
    COMMERCE = 'commerce',
    /** Per-tenant verified sending domains for outbound email. */
    EMAIL_DOMAIN = 'email_domain',
    /** A2P 10DLC brand registrations for SMS. */
    SMS_BRAND = 'sms_brand',
    /** DNS providers connected for sending-domain auto-apply
     *  (Cloudflare / GoDaddy / Namecheap / Route 53). */
    DNS_PROVIDER = 'dns_provider',
    /** ActivePieces app_connection table — per-piece OAuth + API key. */
    APP_CONNECTION = 'app_connection',
}

/**
 * Cross-source connection status, normalized so the dashboard can show
 * a single set of status pills regardless of which underlying table
 * the row came from.
 */
export enum ConnectedToolStatus {
    /** Fully functional — credentials valid, no upstream errors. */
    CONNECTED = 'connected',
    /** Submitted but awaiting upstream review (A2P brand at TCR,
     *  sending domain at SES). Operator action complete; waiting. */
    PENDING = 'pending',
    /** Connection exists but is broken — bad creds, expired token,
     *  upstream rejection. Needs operator attention. */
    ERROR = 'error',
    /** Was working, credentials have lapsed and need reconnecting. */
    EXPIRED = 'expired',
}

export const ConnectedTool = Type.Object({
    /** Stable identifier across the dashboard — composed of
     *  `<category>:<source row id>` so React can use it as a key. */
    id: Type.String(),
    category: Type.Enum(ConnectedToolCategory),
    /** Platform / provider key (e.g. `shopify`, `cloudflare`,
     *  `mailgun`, `twilio_brand`). Used for icon selection in the UI. */
    platform: Type.String(),
    /** Operator-facing label — domain name, store name, brand name. */
    displayName: Type.String(),
    status: Type.Enum(ConnectedToolStatus),
    /** Human-readable status text, e.g. "Verified" / "Pending DNS verification"
     *  / "Twilio rejected — fix and resubmit". The status enum drives the
     *  pill color; this string fills the tooltip / inline text. */
    statusLabel: Type.String(),
    /** ISO timestamp of the last successful validation, when available.
     *  Null for sources that don't track this (most do). */
    lastValidatedAt: Nullable(Type.String()),
    /** Project-scoped URL the operator clicks to manage this row.
     *  Each category links to its existing detail page. */
    detailHref: Type.String(),
    /** Most recent error message when status=ERROR. Null otherwise. */
    errorMessage: Nullable(Type.String()),
})
export type ConnectedTool = Static<typeof ConnectedTool>

export const ListConnectedToolsResponse = Type.Object({
    /** Flat list across categories — the UI groups client-side. */
    tools: Type.Array(ConnectedTool),
    /** Aggregate counts per category, useful for the dashboard
     *  header pills. */
    counts: Type.Object({
        total: Type.Number(),
        connected: Type.Number(),
        pending: Type.Number(),
        error: Type.Number(),
        expired: Type.Number(),
    }),
})
export type ListConnectedToolsResponse = Static<typeof ListConnectedToolsResponse>
