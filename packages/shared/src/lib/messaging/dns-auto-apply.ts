import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * DNS auto-apply — programmatic write of the sending-domain DKIM/SPF
 * records into the tenant's DNS provider. Removes the manual copy-paste
 * step from the sending-domain onboarding flow for the providers we
 * natively support.
 *
 * v1 supported providers (all key-paste — Cloudflare's OAuth program is
 * partner-gated so every comparable SaaS uses scoped API tokens):
 *   - Cloudflare (scoped API token) — biggest single SMB share
 *   - GoDaddy (API key paste) — ~20% of SMB
 *   - Namecheap (API key paste + IP whitelist) — ~10% of SMB
 *   - Route 53 (IAM access key paste) — tech-savvy / dev customers
 *
 * Detection is by NS lookup at form-submit time; the UI prompts the
 * customer to connect their detected provider. Manual records remain
 * the fallback for everyone else (Squarespace, Hover, etc.).
 */

export enum DnsProvider {
    CLOUDFLARE = 'cloudflare',
    GODADDY = 'godaddy',
    NAMECHEAP = 'namecheap',
    ROUTE_53 = 'route_53',
    /** Detected but not natively supported — UI shows manual records only. */
    UNSUPPORTED = 'unsupported',
    /** NS lookup failed or returned nothing — UI shows manual records. */
    UNKNOWN = 'unknown',
}

export enum DnsAuthKind {
    /** OAuth 2.0 — operator registers a provider OAuth app once,
     *  tenants authorize per-domain via redirect flow. */
    OAUTH = 'oauth',
    /** Customer pastes an API key (+ secret / username depending on
     *  provider) collected via a modal form. */
    API_KEY = 'api_key',
    /** AWS IAM access key paste (Route 53 case). Format is technically
     *  api_key but the UI guidance + key shape is AWS-specific. */
    AWS_ACCESS_KEY = 'aws_access_key',
    NONE = 'none',
}

export const DnsProviderDetectionResult = Type.Object({
    /** The NS records observed at lookup time, lowercased. */
    nameservers: Type.Array(Type.String()),
    provider: Type.Enum(DnsProvider),
    /** Human-readable display name — e.g. "Cloudflare", "GoDaddy". */
    displayName: Type.String(),
    /** Whether we have a native auto-apply integration for this provider. */
    autoApplySupported: Type.Boolean(),
    /** How the customer authenticates this provider, when supported. */
    authKind: Type.Enum(DnsAuthKind),
})
export type DnsProviderDetectionResult = Static<typeof DnsProviderDetectionResult>

export enum DnsConnectionStatus {
    /** Customer has authorized + credentials are stored. Ready to push records. */
    CONNECTED = 'connected',
    /** Auth has expired / credentials were revoked. Customer must re-connect. */
    EXPIRED = 'expired',
    /** Last apply attempt failed (e.g. zone not found, permission denied).
     *  `lastError` carries the human-readable reason. */
    FAILED = 'failed',
}

export const DnsProviderConnection = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    provider: Type.Enum(DnsProvider),
    status: Type.Enum(DnsConnectionStatus),
    /** Provider-side account / zone identifier (e.g. Cloudflare account id,
     *  GoDaddy customer id). Surfaced in the UI so the customer can
     *  tell which CF account they connected. */
    accountIdentifier: Nullable(Type.String()),
    /** When the credentials were last used to push records successfully. */
    lastUsedAt: Nullable(Type.String()),
    /** Last error message, if any. */
    lastError: Nullable(Type.String()),
})
export type DnsProviderConnection = Static<typeof DnsProviderConnection>

/** Surfaced on the sending-domain detail UI — what the customer sees. */
export const DnsConnectionSummary = Type.Object({
    detection: DnsProviderDetectionResult,
    /** The customer's existing connection for this provider on this
     *  project, when one exists. */
    connection: Nullable(Type.Object({
        id: ApId,
        status: Type.Enum(DnsConnectionStatus),
        accountIdentifier: Nullable(Type.String()),
        lastUsedAt: Nullable(Type.String()),
        lastError: Nullable(Type.String()),
    })),
})
export type DnsConnectionSummary = Static<typeof DnsConnectionSummary>

export const ApplyDnsRecordsResponse = Type.Object({
    /** Number of records the provider accepted. */
    appliedCount: Type.Number(),
    /** Provider-side identifier for the zone the records were written
     *  to — used for debugging + future cleanup. */
    zoneIdentifier: Type.String(),
})
export type ApplyDnsRecordsResponse = Static<typeof ApplyDnsRecordsResponse>

// ─── REST DTOs ────────────────────────────────────────────────────────

export const ConnectDnsProviderRequest = Type.Object({
    provider: Type.Enum(DnsProvider),
})
export type ConnectDnsProviderRequest = Static<typeof ConnectDnsProviderRequest>
