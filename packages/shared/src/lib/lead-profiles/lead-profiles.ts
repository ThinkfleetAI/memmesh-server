import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Lead Profiles — entity enrichment pillar.
 *
 * Each EnrichmentProfile is a Person or Company target with a growing
 * dossier of typed attributes pulled from many sources over time.
 * Sources contribute attributes with confidence scores; the UI surfaces
 * all candidates so the operator can see provenance.
 *
 * Profiles can be linked: Person ↔ Company (works at), Person ↔ Person
 * (co-workers), Company ↔ Company (parent / subsidiary). Enrichment is
 * async — profile creation kicks off jobs that fan out to source workers
 * in parallel; results stream back as attribute rows.
 *
 * See: growth_os_ideas backlog "Lead Profiles" entry for full architecture.
 */

export enum EnrichmentProfileKind {
    COMPANY = 'company',
    PERSON = 'person',
}

export enum EnrichmentProfileStatus {
    /** Just created — no enrichment job has run yet. */
    NEW = 'new',
    /** Enrichment job in flight — at least one source is fetching. */
    ENRICHING = 'enriching',
    /** All sources finished (or timed out). Dossier is current as of lastEnrichedAt. */
    ENRICHED = 'enriched',
    /** All sources failed; profile has no usable attributes. */
    FAILED = 'failed',
    /** Operator archived this profile — kept for audit but excluded from default lists. */
    ARCHIVED = 'archived',
}

export enum EnrichmentJobKind {
    /** First enrichment after profile creation. */
    INITIAL = 'initial',
    /** Operator clicked "Re-enrich" or scheduled refresh fired. */
    REFRESH = 'refresh',
}

export enum EnrichmentJobStatus {
    PENDING = 'pending',
    RUNNING = 'running',
    COMPLETED = 'completed',
    /** All source runs failed. */
    FAILED = 'failed',
    /** Operator cancelled mid-flight. */
    CANCELLED = 'cancelled',
}

export enum EnrichmentSourceRunStatus {
    PENDING = 'pending',
    RUNNING = 'running',
    SUCCEEDED = 'succeeded',
    FAILED = 'failed',
    /** Source isn't configured for the operator's plan tier — skip. */
    SKIPPED = 'skipped',
    TIMEOUT = 'timeout',
}

export enum EnrichmentLinkKind {
    /** Person works at Company. */
    WORKS_AT = 'works_at',
    /** Person previously worked at Company. */
    WORKED_AT = 'worked_at',
    /** Two people known to be co-workers. */
    CO_WORKER = 'co_worker',
    /** Company A is parent of Company B. */
    PARENT_OF = 'parent_of',
    /** Company A is a subsidiary of Company B. */
    SUBSIDIARY_OF = 'subsidiary_of',
    /** Generic mention — Company appears in the same news article as Person. */
    MENTIONED_WITH = 'mentioned_with',
}

/**
 * Profile root row — kept narrow on purpose. Most data lives on
 * enrichment_attribute rows so we can preserve source provenance.
 * Fields below are the "fast path" the UI shows on a list view
 * without joining attributes.
 */
export const EnrichmentProfile = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    kind: Type.Enum(EnrichmentProfileKind),
    /** Whatever the operator typed first to create this profile —
     *  domain for company, email for person, etc. Free-form so the
     *  resolver can dedupe on a fuzzy match. */
    primaryIdentifier: Type.String(),
    /** Display label for list views. Falls back to primaryIdentifier
     *  until an enrichment run resolves a real name. */
    displayName: Type.String(),
    status: Type.Enum(EnrichmentProfileStatus),
    /** 0-100 — composite of attribute counts × confidence × source diversity.
     *  Used to sort lists and pick "top match" when multiple profiles dedupe. */
    score: Type.Number(),
    /** Cached primary contact fields — duplicated from attribute rows for
     *  list-view performance. Updated whenever the attribute resolver
     *  re-derives canonical values. */
    primaryEmail: Nullable(Type.String()),
    primaryPhone: Nullable(Type.String()),
    primaryWebsite: Nullable(Type.String()),
    /** When the most recent enrichment job completed. Null until first run. */
    lastEnrichedAt: Nullable(Type.String()),
    /** Operator-pinned for watchlist refresh cron. */
    starred: Type.Boolean(),
    /** Free-form operator-attached metadata + notes. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type EnrichmentProfile = Static<typeof EnrichmentProfile>

/**
 * One attribute observed by one source. Multiple sources contribute
 * the same attribute with different values + confidence — the resolver
 * picks the canonical value for the parent profile but keeps every
 * candidate for provenance.
 */
export const EnrichmentAttribute = Type.Object({
    ...BaseModelSchema,
    profileId: ApId,
    /** Dotted path — e.g. 'email', 'phone', 'employee_count', 'tech_stack'. */
    attribute: Type.String(),
    /** Stringified value — caller does the parsing based on attribute name. */
    value: Type.String(),
    /** Source identifier — 'yelp_fusion', 'opencorporates', 'browser_worker',
     *  'agentmark_browser', 'hunter_io', 'operator_paste', etc. */
    sourceName: Type.String(),
    /** 0-100. Source authors set; resolver uses for dedupe ranking. */
    confidence: Type.Number(),
    /** Optional URL the source can prove the value with. */
    evidenceUrl: Nullable(Type.String()),
    /** When this specific observation was captured. */
    capturedAt: Type.String(),
    /** True when this is the resolver-picked canonical value among all
     *  candidates for the same (profileId, attribute) pair. The list
     *  view hides non-canonical rows by default. */
    isCanonical: Type.Boolean(),
})
export type EnrichmentAttribute = Static<typeof EnrichmentAttribute>

/**
 * Person ↔ Company / Person ↔ Person / Company ↔ Company linkage.
 * Bidirectional in concept — kind tells you which direction (e.g.
 * WORKS_AT means fromProfileId is the person, toProfileId is the company).
 */
export const EnrichmentLink = Type.Object({
    ...BaseModelSchema,
    fromProfileId: ApId,
    toProfileId: ApId,
    kind: Type.Enum(EnrichmentLinkKind),
    /** ISO start date if known (employment start, parent acquisition, etc.). */
    startDate: Nullable(Type.String()),
    endDate: Nullable(Type.String()),
    sourceName: Type.String(),
    confidence: Type.Number(),
    evidenceUrl: Nullable(Type.String()),
})
export type EnrichmentLink = Static<typeof EnrichmentLink>

/**
 * One enrichment orchestration job — fans out to many source runs.
 */
export const EnrichmentJob = Type.Object({
    ...BaseModelSchema,
    profileId: ApId,
    kind: Type.Enum(EnrichmentJobKind),
    status: Type.Enum(EnrichmentJobStatus),
    /** Array of source identifiers to run; resolver picks based on
     *  the operator's plan tier + profile kind. */
    sourcesRequested: Type.Array(Type.String()),
    startedAt: Nullable(Type.String()),
    completedAt: Nullable(Type.String()),
    /** Aggregated error messages from failed source runs. Surfaced in
     *  the operator analytics tab. */
    errors: Type.Array(Type.String()),
    /** Total cost in chargeable-action credits across all source runs.
     *  Helps the operator see which profiles burned budget. */
    costCredits: Type.Number(),
    /** User who triggered the job (or null for cron-driven refreshes). */
    triggeredByUserId: Nullable(ApId),
})
export type EnrichmentJob = Static<typeof EnrichmentJob>

/**
 * One source-attempt within a job — captures success/failure + counts
 * for analytics. Used for "this profile last refreshed Square at 12:04"
 * style operator visibility.
 */
export const EnrichmentSourceRun = Type.Object({
    ...BaseModelSchema,
    jobId: ApId,
    profileId: ApId,
    sourceName: Type.String(),
    status: Type.Enum(EnrichmentSourceRunStatus),
    startedAt: Type.String(),
    completedAt: Nullable(Type.String()),
    /** How many attribute rows this source contributed on this run. */
    attributesAdded: Type.Number(),
    /** How many link rows this source contributed (mostly applies to
     *  social / news scrapers that surface relationships). */
    linksAdded: Type.Number(),
    error: Nullable(Type.String()),
    costCredits: Type.Number(),
})
export type EnrichmentSourceRun = Static<typeof EnrichmentSourceRun>

// ─── Request shapes ──────────────────────────────────────────────────

export const CreateEnrichmentProfileRequest = Type.Object({
    kind: Type.Enum(EnrichmentProfileKind),
    /** Free-form identifier — domain, email, phone, full name. The
     *  service de-dups on fuzzy match before inserting. */
    primaryIdentifier: Type.String({ minLength: 1, maxLength: 500 }),
    /** Optional pre-populated display name. Otherwise derived from
     *  primaryIdentifier. */
    displayName: Type.Optional(Type.String({ maxLength: 255 })),
    /** Optional initial sources to enrich from — when null, the
     *  service picks a sensible default for the kind + plan tier. */
    sourcesRequested: Type.Optional(Type.Array(Type.String())),
    /** When true, kicks off the initial enrichment job inline.
     *  Default true — set false for bulk imports where the caller
     *  wants to batch-spawn jobs at the end. */
    enrichImmediately: Type.Optional(Type.Boolean()),
})
export type CreateEnrichmentProfileRequest = Static<typeof CreateEnrichmentProfileRequest>

export const UpdateEnrichmentProfileRequest = Type.Object({
    displayName: Type.Optional(Type.String({ maxLength: 255 })),
    starred: Type.Optional(Type.Boolean()),
    status: Type.Optional(Type.Enum(EnrichmentProfileStatus)),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateEnrichmentProfileRequest = Static<typeof UpdateEnrichmentProfileRequest>

/**
 * Detail view — root profile + all attributes + outgoing links.
 * Returned by GET /:id.
 */
export const EnrichmentProfileWithAttributes = Type.Object({
    profile: EnrichmentProfile,
    attributes: Type.Array(EnrichmentAttribute),
    links: Type.Array(EnrichmentLink),
    /**
     * Recent enrichment jobs for this profile (most recent first, capped
     * server-side). Lets the detail page render a progress banner while
     * sources are running and surface per-source errors after completion
     * without an extra round-trip.
     */
    jobs: Type.Array(EnrichmentJob),
})
export type EnrichmentProfileWithAttributes = Static<typeof EnrichmentProfileWithAttributes>
