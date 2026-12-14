import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * SendingDomain — a tenant's verified outbound sending domain.
 *
 * Each tenant verifies one or more domains they want to send marketing
 * and transactional email from (e.g. `sarahsprintshop.com`). the platform
 * brokers the verification with the underlying transport provider
 * (currently AWS SES) and white-labels the resulting DNS records
 * through `*.growth.thinkfleet.ai` so the customer's DNS never exposes
 * the provider.
 *
 * Verification flow:
 *   1. Tenant submits a domain in the onboarding wizard.
 *   2. We call SES `CreateEmailIdentity` → SES returns DKIM tokens.
 *   3. We provision CNAMEs in our Route 53 zone (`*.growth.thinkfleet.ai`)
 *      that chain to SES's DKIM CNAMEs (`*.dkim.amazonses.com`).
 *   4. We hand the tenant a list of CNAMEs to add to *their* DNS that
 *      target ONLY `*.growth.thinkfleet.ai` — SES is invisible.
 *   5. Tenant adds records → we poll SES verification status.
 *   6. Once verified, the campaign send orchestrator can send `from:
 *      noreply@sarahsprintshop.com` and SES DKIM-signs with the tenant's
 *      domain key — recipients see a fully-aligned, provider-anonymous
 *      email.
 */
export enum SendingDomainStatus {
    /** Identity created with provider, DNS records not yet detected. */
    PENDING_VERIFICATION = 'pending_verification',
    /** Provider has confirmed DKIM/SPF/DMARC alignment — ready to send. */
    VERIFIED = 'verified',
    /** Provider verification failed (records missing, misconfigured, or
     *  retry limit exceeded). Operator can re-trigger verification. */
    FAILED = 'failed',
    /** Operator disabled the domain (e.g. abuse / compliance hold). The
     *  send pipeline must skip sends from disabled domains. */
    DISABLED = 'disabled',
}

export enum SendingDomainProvider {
    /** AWS SES — currently the only supported transport. */
    SES = 'ses',
}

/**
 * A DNS record a tenant needs to add to their domain. The values are
 * white-labeled — they target `*.growth.thinkfleet.ai`, never the
 * underlying provider's hostnames.
 */
export const SendingDomainCustomerRecord = Type.Object({
    /** e.g. "mta._domainkey.sarahsprintshop.com" */
    name: Type.String(),
    /** CNAME | TXT | MX */
    type: Type.String(),
    /** e.g. "tenant-abc.dkim.growth.thinkfleet.ai" — white-labeled,
     *  never amazonses.com. */
    value: Type.String(),
    /** Human-readable hint shown alongside the record in the UI. */
    description: Type.String(),
})
export type SendingDomainCustomerRecord = Static<typeof SendingDomainCustomerRecord>

/**
 * A DNS record we ourselves provision under `*.growth.thinkfleet.ai`
 * in Route 53 to proxy the customer's chain to the underlying provider.
 * Recorded here so we can clean them up when the domain is deleted.
 */
export const SendingDomainInternalRecord = Type.Object({
    /** e.g. "tenant-abc.dkim.growth.thinkfleet.ai" */
    name: Type.String(),
    type: Type.String(),
    /** e.g. "scyizg6mtrqkofzsqxwhybysal27slss.dkim.amazonses.com" */
    value: Type.String(),
})
export type SendingDomainInternalRecord = Static<typeof SendingDomainInternalRecord>

export const SendingDomain = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** The customer-facing domain they want to send FROM, lowercase
     *  ASCII. e.g. "sarahsprintshop.com". */
    domain: Type.String(),
    status: Type.Enum(SendingDomainStatus),
    provider: Type.Enum(SendingDomainProvider),
    /** Provider's domain identity reference. For SES this is the same
     *  string as `domain`; for future providers it may differ. */
    providerIdentityRef: Type.String(),
    /** Raw provider DKIM tokens. For SES, three strings of the form
     *  `<token>` whose final CNAME shape is
     *  `<token>._domainkey.<domain> → <token>.dkim.amazonses.com`. */
    dkimTokens: Type.Array(Type.String()),
    /** Records the customer must add to their DNS — all white-labeled
     *  through `*.growth.thinkfleet.ai`. */
    customerDnsRecords: Type.Array(SendingDomainCustomerRecord),
    /** Records WE provision in Route 53 to proxy the chain to SES.
     *  Recorded for clean teardown when the domain is deleted. */
    internalDnsRecords: Type.Array(SendingDomainInternalRecord),
    /** ISO timestamp when provider confirmed verification. */
    verifiedAt: Nullable(Type.String()),
    /** ISO timestamp of the most recent verification poll. */
    lastCheckedAt: Nullable(Type.String()),
    /** Human-readable reason verification failed, surfaced in the UI. */
    failureReason: Nullable(Type.String()),
    /** Default sending domain for the project. The send orchestrator
     *  picks this when the campaign doesn't specify a sender. */
    isPrimary: Type.Boolean(),
})
export type SendingDomain = Static<typeof SendingDomain>

// ─── REST DTOs ────────────────────────────────────────────────────────

export const CreateSendingDomainRequest = Type.Object({
    /** The domain the tenant wants to verify. Must be a valid FQDN. */
    domain: Type.String({ minLength: 4, maxLength: 253, pattern: '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' }),
    /** When true, mark this as the project's primary sending domain
     *  (and unset any existing primary). Defaults false. */
    setAsPrimary: Type.Optional(Type.Boolean()),
})
export type CreateSendingDomainRequest = Static<typeof CreateSendingDomainRequest>

export const SendingDomainVerificationCheckResponse = Type.Object({
    id: ApId,
    domain: Type.String(),
    status: Type.Enum(SendingDomainStatus),
    verifiedAt: Nullable(Type.String()),
    lastCheckedAt: Nullable(Type.String()),
    /** True when this call moved the status to VERIFIED. */
    transitionedToVerified: Type.Boolean(),
})
export type SendingDomainVerificationCheckResponse = Static<typeof SendingDomainVerificationCheckResponse>
