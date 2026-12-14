import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum LeadSearchProvider {
    /** Deterministic mock data — works without any external API key. */
    STUB = 'stub',
    /** Google Places Nearby Search — requires AP_GOOGLE_PLACES_API_KEY. */
    GOOGLE_PLACES = 'google_places',
    /** external Fusion API — free 5k/day. Returns up to 50/page; we paginate
     *  across multiple pages to surface a fuller result set than a single
     *  Google call. Preferred over Google Places when available because
     *  it's free for SMB-scale usage. Requires AP_YELP_API_KEY. */
    YELP_FUSION = 'yelp_fusion',
    /** Operator-driven scrape from a bookmarklet or browser extension —
     *  the operator is on the page, agentmark extracts the DOM, an LLM
     *  pulls structured leads from the agentmark snapshot. Works on any
     *  site the operator can already see (LinkedIn, external, BBB, contact
     *  pages). */
    BROWSER_ASSISTANT = 'browser_assistant',
    /** Server-side Playwright + agentmark worker. Scheduled scrapes of
     *  legal public directories (external Fusion API, contact pages, BBB).
     *  Runs unattended on a cron. */
    BROWSER_WORKER = 'browser_worker',
    /** Future: thinkfleet browser SaaS for social mining + scraping. */
    THINKFLEET_BROWSER = 'thinkfleet_browser',
    /** Company → emails harvest. Operator types a company name (and
     *  optionally a list of target people). Worker resolves the domain,
     *  MX-verifies it, crawls /contact, /about, /team via Playwright +
     *  agentmark, regex-extracts emails + name proximities, infers the
     *  org's email pattern (e.g. {first}.{last}@), and applies it to the
     *  target people. theHarvester-style flow bounded to legal-public
     *  surfaces (the company's own site + DNS). */
    COMPANY_EMAIL_HARVEST = 'company_email_harvest',
}

export enum LeadSearchStatus {
    PENDING = 'pending',
    RUNNING = 'running',
    COMPLETED = 'completed',
    FAILED = 'failed',
}

/**
 * Target person for COMPANY_EMAIL_HARVEST. Operator wants the worker to
 * try and guess this person's email at the resolved company domain by
 * applying the inferred email pattern.
 */
export const LeadTargetPerson = Type.Object({
    firstName: Type.String({ minLength: 1, maxLength: 64 }),
    lastName: Type.String({ minLength: 1, maxLength: 64 }),
    /** Optional role / job title. Stored on the resulting Lead for
     *  operator context — not used in pattern matching. */
    title: Type.Optional(Type.String({ maxLength: 128 })),
})
export type LeadTargetPerson = Static<typeof LeadTargetPerson>

export const LeadSearchCriteria = Type.Object({
    /** Free-text industry / category for geographic providers, OR a
     *  company name for COMPANY_EMAIL_HARVEST. Provider-side knows how
     *  to interpret it. */
    query: Type.String({ minLength: 1, maxLength: 200 }),
    /** Free-text location — city, address, zip. Required for geographic
     *  providers (external / Places); ignored by COMPANY_EMAIL_HARVEST. */
    location: Type.Optional(Type.String({ maxLength: 200 })),
    /** Search radius in miles. Stub + Places use this. */
    radiusMiles: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
    /** Optional minimum Google star rating filter. */
    minRating: Type.Optional(Type.Number({ minimum: 0, maximum: 5 })),
    /** For COMPANY_EMAIL_HARVEST only: people the operator wants to
     *  email. The worker infers the company's email pattern from
     *  harvested emails on the company site and applies it to these
     *  names. Each guessed email becomes a Lead with isGuessed=true in
     *  metadata. */
    targetPeople: Type.Optional(Type.Array(LeadTargetPerson, { maxItems: 50 })),
})
export type LeadSearchCriteria = Static<typeof LeadSearchCriteria>

export const LeadSearch = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    criteria: LeadSearchCriteria,
    provider: Type.Enum(LeadSearchProvider),
    status: Type.Enum(LeadSearchStatus),
    leadCount: Type.Number(),
    convertedCount: Type.Number(),
    errorMessage: Nullable(Type.String()),
})
export type LeadSearch = Static<typeof LeadSearch>

export const Lead = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    leadSearchId: ApId,
    /** Display name (business name). */
    name: Type.String(),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    website: Nullable(Type.String()),
    address: Nullable(Type.String()),
    businessName: Nullable(Type.String()),
    rating: Nullable(Type.Number()),
    /** What provider produced this lead. */
    source: Type.String(),
    sourceUrl: Nullable(Type.String()),
    /** 0-100 — provider-specific quality score. */
    confidence: Type.Number(),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    /** Set when the operator converted this lead into a Customer. */
    customerId: Nullable(ApId),
    convertedAt: Nullable(Type.String()),
})
export type Lead = Static<typeof Lead>

export const CreateLeadSearchRequest = Type.Object({
    name: Type.Optional(Type.String({ maxLength: 255 })),
    criteria: LeadSearchCriteria,
    /** Explicit provider override. When omitted, the server picks the
     *  best geographic provider based on configured API keys
     *  (external / google / stub). Set to COMPANY_EMAIL_HARVEST to run the
     *  email-harvest flow instead — that path ignores `location` and
     *  reads `targetPeople` from criteria. */
    provider: Type.Optional(Type.Enum(LeadSearchProvider)),
})
export type CreateLeadSearchRequest = Static<typeof CreateLeadSearchRequest>

/**
 * Bookmarklet / Chrome-extension wire format. The browser eval's
 * agentmark's EXTRACTOR_SCRIPT in the page context, which returns a
 * RawExtraction object — that's what we POST. Server runs buildSnapshot
 * + serializeSnapshot to get the markdown that goes to the LLM.
 *
 * Schema mirrors RawExtraction in @thinkfleet/agentmark — kept loose
 * here (Type.Record/Type.Unknown) so the agentmark spec can evolve
 * without breaking validation.
 */
export const ExtractFromPageRequest = Type.Object({
    /** Source URL the extraction came from (operator's tab URL). */
    sourceUrl: Type.String({ minLength: 1, maxLength: 2048 }),
    /** Wire format. 'agentmark_raw' is the RawExtraction JSON.
     *  'html' is a fallback for sources that can't run the extractor
     *   (e.g. server-rendered email payloads). */
    format: Type.Union([Type.Literal('agentmark_raw'), Type.Literal('html')]),
    /** RawExtraction JSON object (when format=agentmark_raw). */
    extraction: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    /** Raw HTML (when format=html). Max 1MB. */
    html: Type.Optional(Type.String({ maxLength: 1_000_000 })),
    /** Optional operator-supplied note for this capture. */
    note: Type.Optional(Type.String({ maxLength: 500 })),
})
export type ExtractFromPageRequest = Static<typeof ExtractFromPageRequest>

export const ExtractFromPageResponse = Type.Object({
    leadSearchId: ApId,
    leadCount: Type.Number(),
    /** True when the same (sourceUrl + content hash) was extracted in
     *  the last 5 minutes — server returned the cached extraction
     *  instead of running a fresh LLM pass. */
    cached: Type.Boolean(),
})
export type ExtractFromPageResponse = Static<typeof ExtractFromPageResponse>

/**
 * Worker-to-API push-back for ad-hoc LeadSearch runs (COMPANY_EMAIL_HARVEST
 * and any future Playwright provider that runs as a BullMQ job rather
 * than inline in the API). Worker has structured leads ready to write
 * — this endpoint just inserts them and flips the search's status,
 * unlike /extract-from-page which runs an LLM extraction step.
 *
 * Posted via the worker's service-principal bearer token.
 */
export const FinalizeLeadSearchLead = Type.Object({
    name: Type.String(),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    website: Nullable(Type.String()),
    address: Nullable(Type.String()),
    rating: Nullable(Type.Number()),
    sourceUrl: Nullable(Type.String()),
    confidence: Type.Number({ minimum: 0, maximum: 100 }),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type FinalizeLeadSearchLead = Static<typeof FinalizeLeadSearchLead>

export const FinalizeLeadSearchRequest = Type.Object({
    status: Type.Union([
        Type.Literal('completed'),
        Type.Literal('failed'),
    ]),
    leads: Type.Array(FinalizeLeadSearchLead),
    errorMessage: Type.Optional(Nullable(Type.String())),
})
export type FinalizeLeadSearchRequest = Static<typeof FinalizeLeadSearchRequest>

/**
 * Bulk-convert N leads from one search into CRM customers. Per-lead
 * errors are returned non-throwing so the operator sees which rows
 * landed and which didn't.
 */
export const BulkConvertLeadsRequest = Type.Object({
    leadIds: Type.Array(ApId, { minItems: 1, maxItems: 200 }),
})
export type BulkConvertLeadsRequest = Static<typeof BulkConvertLeadsRequest>

export const BulkConvertLeadsResponse = Type.Object({
    converted: Type.Array(Type.Object({
        leadId: ApId,
        customerId: ApId,
    })),
    skipped: Type.Array(Type.Object({
        leadId: ApId,
        reason: Type.String(),
    })),
})
export type BulkConvertLeadsResponse = Static<typeof BulkConvertLeadsResponse>

/**
 * Schedule for unattended server-side scrapes (Phase 3 — browser-worker
 * service). Operator picks a query/location/cadence and the worker
 * delivers leads to the same Browser Assistant inbox.
 */
export enum LeadScrapeCadence {
    DAILY = 'daily',
    WEEKLY = 'weekly',
    MONTHLY = 'monthly',
}

export const LeadScrapeSchedule = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    criteria: LeadSearchCriteria,
    cadence: Type.Enum(LeadScrapeCadence),
    /** Cap leads per run so a search doesn't blow up the inbox. */
    maxLeadsPerRun: Type.Number(),
    enabled: Type.Boolean(),
    lastRunAt: Nullable(Type.String()),
    lastRunStatus: Nullable(Type.String()),
    lastRunError: Nullable(Type.String()),
    nextRunAt: Nullable(Type.String()),
    /** Sources the worker should consult. Subset of LeadSearchProvider
     *  string values that the worker supports (yelp_api, opencorporates,
     *  google_places, contact_page_extraction). */
    sources: Type.Array(Type.String()),
    createdByUserId: Nullable(ApId),
})
export type LeadScrapeSchedule = Static<typeof LeadScrapeSchedule>

export const CreateLeadScrapeScheduleRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    criteria: LeadSearchCriteria,
    cadence: Type.Enum(LeadScrapeCadence),
    maxLeadsPerRun: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
    sources: Type.Optional(Type.Array(Type.String({ maxLength: 64 }))),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateLeadScrapeScheduleRequest = Static<typeof CreateLeadScrapeScheduleRequest>

export const UpdateLeadScrapeScheduleRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    criteria: Type.Optional(LeadSearchCriteria),
    cadence: Type.Optional(Type.Enum(LeadScrapeCadence)),
    maxLeadsPerRun: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
    sources: Type.Optional(Type.Array(Type.String({ maxLength: 64 }))),
    enabled: Type.Optional(Type.Boolean()),
})
export type UpdateLeadScrapeScheduleRequest = Static<typeof UpdateLeadScrapeScheduleRequest>
