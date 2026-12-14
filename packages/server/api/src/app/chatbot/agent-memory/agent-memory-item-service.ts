import http from 'http'
import https from 'https'
import {
    ActivepiecesError,
    AIProviderName,
    apId,
    ClawdbotMemoryItem,
    CreateMemoryItemRequest,
    ErrorCode,
    isNil,
    isTrivialPrompt,
    MemoryFeedbackRating,
    MemoryImpact,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    MemorySearchResult,
    MemoryStatus,
    normalizeRewrittenQuery,
    PlatformUsageMetric,
    ReviewQueueItem,
    UpdateMemoryItemRequest,
} from '@activepieces/shared'
import axios from 'axios'

/**
 * Keep-alive agents for the embed-server call on the search hot path. Node's
 * default agent opens a new TCP connection per request; see the note at the
 * call site in `embedViaRemoteBox`.
 */
const embedHttpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 32 })
const embedHttpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 32 })
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { aiProviderService } from '../../ai/ai-provider-service'
import { repoFactory } from '../../core/db/repo-factory'
import { databaseConnection } from '../../database/database-connection'
import { floByteBillingService } from '../../flobyte/billing/billing.service'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { embeddingService } from '../../knowledge-base/embedding.service'
import { memoryClient } from '../../memory-client'
import { MemoryScope as ProtoScope, MemoryStatus as ProtoStatus } from '../../memory-client/generated/memory'
import { memorySettingsService } from '../../memory-settings/memory-settings.service'
import { AgentMemoryFeedbackEntity } from './agent-memory-feedback-entity'
import { AgentMemoryItemEntity } from './agent-memory-item-entity'
import { MemoryFeature, MemoryMeter } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'
import { writeDepEdgesForMemory } from './dep-kg-writer-service'
import { depBoostWeight, isDepParseConfigured, kgFetchMinIdf, kgFetchTopN, parseDepKeys, parseDepKeysBatch } from './dep-parse-client'
import { resolveFirstPerson } from './first-person'
import { adaptiveAlphaForScope } from './hybrid-blend'
import { KG_FACT_GENERATOR, kgFactIndexEnabled, kgFactTopN } from './kg-fact-index'
import { ARCHIVE_LEARNED_DAYS, shouldArchive } from './memory-archival-policy'
import { memoryAuditService } from './memory-audit-service'
import { deriveSessionKey, parseSpeaker } from './memory-axes'
import { isMemoryExtractionEnabled } from './memory-graph-helpers'
import {
    isMemoryExtractionEnabledForProject,
    memoryGraphService,
} from './memory-graph-service'
import { assembleMemoryWithinBudget, MemoryEntry } from './memory-token-budget'
import { trustMultiplier } from './memory-trust'
import { doc2queryEnabled } from './query-index-service'
import { isRerankConfigured, rerankBlend, rerankDocuments, rerankTopN } from './reranker-client'
import { buildStructuralGraphForItem } from './structural-graph-builder'
import { annotateRelativeDates } from './temporal-annotate'
import { dateWindowBoost, dateWindowPageShare, dateWindowSlackDays, dateWindowTopN, isTemporalParseEnabled, parseTimeWindow } from './temporal-parse-client'
import { TEMPORAL_GENERATOR, temporalVariantEnabled, temporalVariantTopN } from './temporal-variant-index'
import { audienceFilter, audiencePredicate, audienceWhere, isReadable } from './memory-audience'

// MEMORY_GRPC_ENABLED feature flag. When 'true', create() routes writes
// through the Rust memory-retrieve gRPC service instead of TypeORM.
// Reads (search/list/get) still hit Postgres directly — both sides
// share the same `clawdbot_memory_item` table so the row written via
// gRPC is immediately readable via TypeORM.
/**
 * Subject-anchored enumeration arm. Default OFF until it is measured end to end.
 *
 * "The values are retrievable" and "the score improves" came apart repeatedly
 * while building this: GLiNER was wired and served zero requests, the engine's
 * subject arm was enabled and returned nothing, an LLM wrote 10,260 edges that
 * nothing read. So this ships dark and gets turned on by a measurement.
 */
const subjectEnumerationEnabled = (): boolean =>
    process.env.AP_MEMORY_SUBJECT_ENUM_ENABLED === 'true'

/**
 * How many distinct values to return. Generous ON PURPOSE.
 *
 * The arm exists because top-k truncates a set that needs to be complete, so a
 * tight cap here rebuilds the same bug one layer down. Measured: a subject with
 * 88 distinct values costs ~322 tokens for the WHOLE aggregate — cheaper than a
 * single retrieved memory's worth of conversation. Completeness is the product;
 * the token saving is a side effect of returning values instead of turns.
 */
const subjectEnumerationLimit = (): number =>
    Math.max(1, Number(process.env.AP_MEMORY_SUBJECT_ENUM_LIMIT ?? 150))

/**
 * Width of `clawdbot_memory_item.embedding`, set by migration 3540
 * (AlterMemoryEmbeddingDim1024). A caller-supplied query vector must match it
 * exactly: pgvector compares dimensions strictly and rejects the whole query
 * otherwise.
 */
/**
 * How many distinct memories the doc2query arm may pull in per search.
 *
 * Capped low on purpose. Every generated question competes in the same vector
 * space as every other memory's questions, so a large N does not just find more
 * right answers — it finds more wrong ones. The probe that motivated the
 * feature generated questions for GOLD memories only, which measures the upside
 * and is blind to that noise, so the honest default is small until the arm has
 * been measured against a fully generated corpus.
 */
const doc2queryTopN = (): number =>
    Math.min(100, Math.max(1, Number(process.env.AP_MEMORY_DOC2QUERY_TOP_N ?? 20)))

export const MEMORY_EMBEDDING_DIM = 1024

/**
 * Memories returned per search when nobody says otherwise.
 *
 * 50 is the product default AND the budget the published LOCOMO / LongMemEval
 * numbers are measured at, so these must not drift apart: a different default
 * silently changes what those figures describe.
 *
 * Overridable per project (`retrieval.defaultLimit`) and per call, because page
 * size is the caller's cost dial — every memory returned is tokens they pay on
 * every turn.
 */
export const DEFAULT_SEARCH_LIMIT = 50

/**
 * Ceiling for a single search, when a project sets none.
 *
 * Bounds the reranker's work: the cross-encoder scores every candidate on the
 * page, so an unbounded limit turns one request into an unbounded GPU job.
 * A project that wants k=200 raises `retrieval.maxLimit`.
 */
export const MAX_SEARCH_LIMIT = 200

/**
 * Whether a caller-supplied query vector can safely be handed to pgvector.
 *
 * Checked rather than trusted because this value is interpolated into SQL as a
 * vector literal. A NaN or an Infinity serialises to something pgvector cannot
 * parse, and a wrong length is an immediate error — either way the failure
 * would land on the search hot path, so an unusable vector is rejected here and
 * the caller silently gets ordinary text embedding instead.
 */
function isUsableQueryVector(v: number[] | undefined): boolean {
    return Array.isArray(v)
        && v.length === MEMORY_EMBEDDING_DIM
        && v.every((n) => typeof n === 'number' && Number.isFinite(n))
}

const grpcWritesEnabled = (): boolean => process.env.MEMORY_GRPC_ENABLED === 'true'

const scopeToProto = (s: MemoryScope): ProtoScope => {
    switch (s) {
        case MemoryScope.PLATFORM: return ProtoScope.SCOPE_PLATFORM
        case MemoryScope.PROJECT: return ProtoScope.SCOPE_PROJECT
        case MemoryScope.LOCATION: return ProtoScope.SCOPE_LOCATION
        case MemoryScope.AGENT: return ProtoScope.SCOPE_AGENT
        case MemoryScope.USER: return ProtoScope.SCOPE_USER
        case MemoryScope.SESSION: return ProtoScope.SCOPE_SESSION
        default: return ProtoScope.SCOPE_PROJECT
    }
}

const statusToProto = (s: MemoryStatus): ProtoStatus => {
    switch (s) {
        case MemoryStatus.PENDING: return ProtoStatus.STATUS_PENDING
        case MemoryStatus.CONFIRMED: return ProtoStatus.STATUS_CONFIRMED
        case MemoryStatus.SUPERSEDED: return ProtoStatus.STATUS_SUPERSEDED
        case MemoryStatus.REJECTED: return ProtoStatus.STATUS_REJECTED
        default: return ProtoStatus.STATUS_CONFIRMED
    }
}

const memoryRepo = repoFactory(AgentMemoryItemEntity)
const feedbackRepo = repoFactory(AgentMemoryFeedbackEntity)

/** One subject's roll-up for the dashboard Insights, derived from the full
 * corpus (not a client-side sample). Subject-kind-agnostic. */
export type SubjectInsightRow = {
    kind: string
    externalId: string
    memoryCount: number
    /** ISO timestamp of the subject's most recent memory. */
    lastSeen: string
    avgImportance: number
}

// ─── Impact classification keywords ─────────────────────────────────
const HIGH_IMPACT_PATTERNS = [
    /\$[\d,.]+/i,                         // dollar amounts
    /\b\d+%\s*(discount|markup|margin)/i, // percentages in financial context
    /\bpolicy\s*(number|#|no\.?)/i,       // policy identifiers
    /\bcompliance\b/i,
    /\bregulat(ory|ion)/i,
    /\blegal\b/i,
    /\bSSN\b|\bsocial\s*security/i,
    /\bEIN\b|\btax\s*id/i,
    /\bcoverage\s*(limit|amount)/i,
    /\bpremium\b/i,
    /\bdeductible\b/i,
    /\beffective\s*date\b/i,
    /\bexpir(ation|y)\s*date\b/i,
    /\bclaim\s*(number|#|no\.?)/i,
    /\baccount\s*(number|#|no\.?)/i,
    /\brouting\s*(number|#)/i,
    /\bcontract\b/i,
    /\bSLA\b/i,
]

/**
 * Classifies whether a memory content is high-impact (requires human confirmation)
 * or low-impact (can auto-confirm).
 *
 * PATENT NOTE: This "Adaptive Impact Classification for Agent Memory Persistence"
 * system classifies extracted facts by business impact to determine confirmation
 * requirements — a novel approach combining pattern matching with source-trust
 * scoring for autonomous agent memory management.
 */
function classifyImpact(content: string, source: MemoryItemSource | undefined): MemoryImpact {
    // User-stated facts are inherently confirmed by the user
    if (source === MemoryItemSource.USER_STATED || source === MemoryItemSource.MANUAL) {
        return MemoryImpact.LOW
    }

    for (const pattern of HIGH_IMPACT_PATTERNS) {
        if (pattern.test(content)) {
            return MemoryImpact.HIGH
        }
    }
    return MemoryImpact.LOW
}

/**
 * Best-effort memory TYPE inference for the ingest "Auto" path.
 *
 * When a caller ingests without an explicit `type` (the MemMesh piece's
 * "Auto — let the engine classify" option), pick a type from the content.
 * Keyword-based and deterministic like classifyImpact — cheap, no LLM,
 * deliberately conservative (falls back to OBSERVATION). This is NOT the
 * accurate, multi-type path: the Observe/extraction pipeline (LLM) is what
 * decomposes one input into several correctly-typed memories. Ordered from
 * most-specific to least so a match short-circuits.
 */
function classifyType(content: string): MemoryItemType {
    const c = content.toLowerCase()
    if (/\b(actually|correction|i meant|scratch that|to correct|update:)\b/.test(c)) {
        return MemoryItemType.CORRECTION
    }
    if (/\b(prefers?|preferred|likes?|loves?|hates?|wants?|would rather|favou?rite|opt(s|ed)? for)\b/.test(c)) {
        return MemoryItemType.PREFERENCE
    }
    if (/\b(must|should always|should never|never|always|requires?|required|policy|not allowed|mandatory|forbidden)\b/.test(c)) {
        return MemoryItemType.RULE
    }
    if (/\b(in summary|to summarize|overall|tl;dr|recap|key takeaways?)\b/.test(c)) {
        return MemoryItemType.SUMMARY
    }
    if (/\b(because|therefore|which means|suggests?|indicates?|implies|trend|correlat)/.test(c)) {
        return MemoryItemType.INSIGHT
    }
    if (/\b(ordered|purchased|bought|paid|cancell?ed|refunded|signed up|logged (in|out)|completed|shipped|delivered|booked|scheduled|joined|upgraded|downgraded|churned|renewed|attended|happened|occurred)\b/.test(c)
        || /\b\d{4}-\d{2}-\d{2}\b/.test(c)) {
        return MemoryItemType.EVENT
    }
    if (/\b(is|are|was|were|has|have|had|will be)\b/.test(c)) {
        return MemoryItemType.FACT
    }
    return MemoryItemType.OBSERVATION
}

/**
 * Determines initial status based on impact and source.
 *
 * PATENT NOTE: "Source-Aware Memory Confirmation Workflow" — automatically routes
 * agent-extracted memories through different confirmation paths based on the
 * combination of extraction source trust level and content impact classification.
 */
function determineInitialStatus(
    impact: MemoryImpact,
    source: MemoryItemSource | undefined,
): MemoryStatus {
    // Admin-created and user-stated always confirmed immediately
    if (source === MemoryItemSource.ADMIN_CREATED || source === MemoryItemSource.USER_STATED || source === MemoryItemSource.MANUAL) {
        return MemoryStatus.CONFIRMED
    }
    // High-impact inferred facts require human confirmation
    if (impact === MemoryImpact.HIGH && (source === MemoryItemSource.INFERRED || source === MemoryItemSource.EXTRACTION)) {
        return MemoryStatus.PENDING
    }
    // Low-impact auto-confirms
    return MemoryStatus.CONFIRMED
}

/**
 * Event time for a create: explicit `validFrom` wins; otherwise fall back to a
 * parseable `metadata.occurredAt`. Returns `undefined` when the caller supplied
 * neither, so each write path can apply its own default.
 *
 * Why read the metadata copy at all: every SDK shipped before the fix (TS <=
 * 0.5, and the Python/.NET/Go/Rust clients still unpublished with it) put event
 * time ONLY in `metadata.occurredAt` and never set `validFrom`. Since validFrom
 * is what behavior mining buckets on, a backfill from any of those clients
 * silently dated to ingest time and produced patterns describing the import run.
 * Honouring the metadata copy here fixes every already-deployed client without
 * anyone upgrading — which matters because we can't make customers redeploy.
 */
function resolveEventTime(request: { validFrom?: string, metadata?: unknown }): string | undefined {
    if (request.validFrom) {
        return request.validFrom
    }
    const md = request.metadata
    if (isNil(md) || typeof md !== 'object') {
        return undefined
    }
    const occurredAt = (md as { occurredAt?: unknown }).occurredAt
    if (typeof occurredAt !== 'string') {
        return undefined
    }
    const parsed = Date.parse(occurredAt)
    // A malformed occurredAt falls through to the caller's default rather than
    // throwing — a bad timestamp shouldn't reject an otherwise-valid memory.
    return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString()
}

function determineConfidence(source: MemoryItemSource | undefined): number {
    switch (source) {
        case MemoryItemSource.USER_STATED:
        case MemoryItemSource.ADMIN_CREATED:
        case MemoryItemSource.MANUAL:
            return 1.0
        case MemoryItemSource.CORRECTED:
            return 0.95
        case MemoryItemSource.EXTRACTION:
        case MemoryItemSource.SESSION_MEMORY:
            return 0.8
        case MemoryItemSource.OBSERVATIONAL:
            return 0.7
        case MemoryItemSource.INFERRED:
            return 0.6
        default:
            return 0.75
    }
}

function determineScopeFromRequest(request: CreateMemoryItemRequest): MemoryScope {
    if (request.scope) return request.scope
    if (request.sessionKey) return MemoryScope.SESSION
    if (request.chatIdentityId) return MemoryScope.USER
    if (request.chatbotId) return MemoryScope.AGENT
    if (request.locationId) return MemoryScope.LOCATION
    return MemoryScope.PROJECT
}

/**
 * Walks a location upward through `parentLocationId` and returns the chain
 * of IDs (the location itself + all ancestors). Used by retrieval to scope
 * LOCATION memories so a query at Location B sees memories at B, B's parent,
 * B's grandparent, etc., but not at unrelated sibling locations.
 *
 * Depth-capped at 20 to defeat any accidental cycle.
 */
async function getLocationChain(rootLocationId: string): Promise<string[]> {
    const ds = databaseConnection()
    const rows = await ds.query(
        `WITH RECURSIVE chain AS (
            SELECT id, "parentLocationId", 0 AS depth
            FROM "location"
            WHERE id = $1
            UNION ALL
            SELECT l.id, l."parentLocationId", c.depth + 1
            FROM "location" l
            JOIN chain c ON l.id = c."parentLocationId"
            WHERE c.depth < 20
        )
        SELECT id FROM chain`,
        [rootLocationId],
    )
    return (rows as Array<{ id: string }>).map((r) => r.id)
}

// ─── Unified Retrieval Scorer ─────────────────────────────────────────
//
// PATENT NOTE: "Scope-Weighted Tri-Factor Memory Retrieval" — combines
// recency, importance, and semantic similarity with per-scope weights
// to rank candidate memories. Diverges from pure-similarity retrieval
// (which over-recalls stale or irrelevant high-similarity matches) by
// composing three orthogonal signals into a single rank.
//
// Generative Agents (Park et al., 2023) introduced the recency × importance
// × relevance composition; the per-scope weighting here is novel: PLATFORM
// memories weight importance highest (foundational facts persist regardless
// of recency); SESSION memories weight recency highest (active conversation
// context decays fastest); LOCATION balances toward recency (location state
// shifts).

type ScopeWeights = { recency: number, importance: number, similarity: number }

const SCOPE_WEIGHTS: Record<MemoryScope, ScopeWeights> = {
    [MemoryScope.PLATFORM]: { recency: 0.10, importance: 0.50, similarity: 0.40 },
    [MemoryScope.PROJECT]: { recency: 0.20, importance: 0.40, similarity: 0.40 },
    [MemoryScope.LOCATION]: { recency: 0.30, importance: 0.30, similarity: 0.40 },
    [MemoryScope.AGENT]: { recency: 0.20, importance: 0.40, similarity: 0.40 },
    [MemoryScope.USER]: { recency: 0.40, importance: 0.20, similarity: 0.40 },
    [MemoryScope.SESSION]: { recency: 0.50, importance: 0.10, similarity: 0.40 },
}

// Half-life for the recency decay. One week is a reasonable default —
// memories from yesterday score ~0.91, last week 0.50, last month 0.06.
// Tunable per scope later if needed.
/**
 * Optional env override for the scope weight blend, as "recency,importance,similarity".
 *
 * Exists to make the blend measurable. The cross-encoder's verdict is folded
 * into `similarity`, which is only 0.40 of the final score — so 60% of ranking
 * ignores the reranker. Whether that is the right split has never been tested;
 * AP_MEMORY_SCORE_WEIGHTS makes it a one-flag experiment instead of a deploy.
 *
 * Applies to every scope when set. Values are normalised so they always sum to
 * 1 — an un-normalised blend would silently change the score's SCALE as well as
 * its shape, which would confound exactly the comparison this enables.
 */
function scoreWeightsOverride(): ScopeWeights | null {
    const raw = process.env.AP_MEMORY_SCORE_WEIGHTS?.trim()
    if (!raw) return null
    const parts = raw.split(',').map((p) => Number(p.trim()))
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) return null
    const sum = parts[0] + parts[1] + parts[2]
    if (sum <= 0) return null
    return { recency: parts[0] / sum, importance: parts[1] / sum, similarity: parts[2] / sum }
}

const RECENCY_HALF_LIFE_HOURS = 24 * 7

function computeRecency(lastTouchedIso: string | null | undefined, nowMs: number): number {
    if (!lastTouchedIso) return 0
    const lastMs = new Date(lastTouchedIso).getTime()
    if (!Number.isFinite(lastMs)) return 0
    const hoursSince = Math.max(0, (nowMs - lastMs) / (1000 * 60 * 60))
    return Math.pow(0.5, hoursSince / RECENCY_HALF_LIFE_HOURS)
}

// ─── Hebbian reinforcement ───────────────────────────────────────────
//
// "Used memories strengthen." Each recall increments accessCount (see
// bumpLastAccessed). We map that raw count into a bounded [0,1)
// reinforcement signal via a saturating curve:
//
//     reinforcement = 1 - 0.5 ^ (accessCount / K)
//
// K is the count at which reinforcement reaches 0.5 (one half-saturation).
// With K=5: 1 access → 0.13, 5 → 0.50, 15 → 0.875, 30 → ~0.98. Saturating
// so a hot memory can't run away unbounded — it asymptotes at 1.
//
// The term is folded MULTIPLICATIVELY into the final score:
//
//     score = base * (1 + REINFORCEMENT_ALPHA * reinforcement)
//
// With REINFORCEMENT_ALPHA = 0.25 a fully-saturated memory gets at most a
// +25% nudge. This is deliberately conservative: reinforcement augments
// the existing recency × importance × similarity blend without ever
// overturning a clearly-more-relevant result. Realizes the Hebbian
// "frequently-accessed memories strengthen and rank higher" mechanism.
const REINFORCEMENT_K = 5
/**
 * Hebbian bonus ceiling, env-tunable so it can be neutralised for a controlled
 * measurement.
 *
 * This term turned out to do far more work than intended. Because retrieval
 * WRITES accessCount, running the same benchmark questions repeatedly promoted
 * exactly the memories that answer them — the corpus partly learned the test
 * set. Observed on a drifted corpus: a memory with similarity 0.33 scoring
 * 0.664 against a similarity-0.87 memory scoring 0.716.
 *
 * Set AP_MEMORY_REINFORCEMENT_ALPHA=0 to measure retrieval without it.
 */
const REINFORCEMENT_ALPHA = (() => {
    const raw = Number(process.env.AP_MEMORY_REINFORCEMENT_ALPHA ?? 0.25)
    return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 1) : 0.25
})()

function computeReinforcement(accessCount: number | null | undefined): number {
    const n = Math.max(0, accessCount ?? 0)
    if (n === 0) return 0
    return 1 - Math.pow(0.5, n / REINFORCEMENT_K)
}

/**
 * Predicates that carry an ANSWER, as opposed to classification scaffolding.
 *
 * A subject has ~49 predicates at one hop and most are labels the extractor
 * attaches to every memory (`about`, `speech_act`, `sentiment`,
 * `time_orientation`, `topic_domain`). Enumerating those returns noise with the
 * same shape as signal, so the walk is restricted to the predicates that hold
 * facts about the subject.
 */
/**
 * Classification scaffolding the extractor stamps on nearly every memory. These
 * are the only predicates worth excluding by name — everything else in the graph
 * is open vocabulary and may legitimately hold an answer, so a DENY list
 * generalises where an allow list would quietly drop a domain's real predicates.
 */
const CLASSIFICATION_PREDICATES = new Set([
    'about',
    'time_orientation',
    'topic_domain',
    'speech_act',
    'sentiment',
])

/**
 * Frame predicates, which are the only ones NOT derived from the text.
 *
 * 188 of the 200 predicates in a real corpus are open-vocabulary — `works_on`,
 * `depends_on`, `references`, `has_condition`, `holds_position`, `recommends` —
 * produced from whatever was ingested. Those need no vocabulary here: the
 * question's own verb matches them directly.
 *
 * These twelve come from the GLiNER frame schema instead of a verb, so a
 * question's verb can never match them. They get the only hint table, and it
 * stays this short deliberately.
 */
const FRAME_PREDICATE_HINTS: ReadonlyArray<readonly [readonly string[], readonly string[]]> = [
    [['item', 'items', 'gift', 'gifts', 'bought', 'buy'], ['involved_item']],
    [['activity', 'activities', 'hobby', 'hobbies', 'sport', 'sports'], ['involved_activity', 'participated_in']],
]

/**
 * Which predicates to enumerate for this question.
 *
 * Domain-general BY CONSTRUCTION: the question is dep-parsed by the same spaCy
 * sidecar that produced the graph's predicates, so both sides speak the same
 * open vocabulary. "What does the auth service depend on?" yields the lemma
 * `depend` and matches `depends_on`; "what condition does Jamie have?" matches
 * `has_condition`; "which vendors do we use?" matches `uses`. None of those
 * words appear anywhere in this file, which is the point — a hardcoded English
 * noun list would serve one domain and silently fail a developer, a marketer,
 * or someone tracking a family member.
 *
 * `available` is the predicates this SUBJECT actually has, so the match is
 * against reality rather than a global vocabulary.
 *
 * Falls back to everything available when nothing matches. A miss costs a wider
 * list, never an empty one.
 */
function predicatesForQuestion(
    queryPredicates: string[],
    queryText: string,
    available: string[],
): string[] {
    const avail = new Set(available)

    // 1. The question's own verbs, matched against this subject's predicates.
    //    `depend` -> `depends_on`, `use` -> `uses`, `teach` -> `teaches`.
    const byVerb = available.filter((p) => {
        const bare = p.replace(/^(has|is)_/, '').replace(/_(to|on|at|in|with|of)$/, '')
        return queryPredicates.some((qp) => bare === qp || bare.startsWith(qp) || qp.startsWith(bare))
    })
    // PREFERENCE, not a filter. The question's verb is frequently NOT the verb
    // the extractor normalised to: "what flooring is Jon LOOKING FOR" against a
    // turn stored as `likes -> Marley flooring`. Treating the verb match as
    // exclusive dropped an answer we had already proven retrievable, and
    // returned "investor, place" instead.
    //
    // So matched predicates go FIRST and the rest follow. Ordering improves
    // precision under the value cap; excluding costs recall outright.
    if (byVerb.length > 0) {
        const rest = available.filter((p) => !byVerb.includes(p))
        return [...byVerb, ...rest]
    }

    // 2. Frame predicates, which no verb can match.
    const words = new Set(queryText.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean))
    for (const [triggers, preds] of FRAME_PREDICATE_HINTS) {
        if (triggers.some((t) => words.has(t))) {
            const hit = preds.filter((p) => avail.has(p))
            if (hit.length > 0) {
                const rest = available.filter((p) => !hit.includes(p))
                return [...hit, ...rest]
            }
        }
    }

    // 3. Everything this subject has.
    return available
}


/**
 * Is this a counting question?
 *
 * Kept deliberately narrow. A false positive turns a plain lookup into a dated
 * occurrence list, which is noisier for a question that only wants a value, so
 * only shapes that unambiguously ask for a quantity match.
 *
 * Measured motivation: count-shaped questions are 43% of LongMemEval and 55% of
 * its failures, and the wrong answers visibly enumerate what they found before
 * landing one short ("Three: Austin, Portland, and..." against a gold of four).
 * The model is counting prose scattered across sessions rather than a list.
 */
export function isCountQuestion(query: string): boolean {
    return /\b(how many|how often|how much|number of|how many times)\b/i.test(query || '')
}

/**
 * Subject-anchored enumeration — the aggregate top-k structurally cannot build.
 *
 * Similarity returns the 50 NEAREST memories; a question like "what flooring is
 * Jon after" or "how many kitchen items did I fix" needs the COMPLETE set. Those
 * are different queries, and no amount of reranking turns one into the other.
 *
 * Measured on a real failure: "What kind of flooring is Jon looking for?" missed
 * the answer entirely in top-50, while a one-hop walk from the Jon entity
 * returns `likes -> [..., Marley flooring, ...]` among 88 values costing ~322
 * tokens in total.
 *
 * NOT everything is reachable at one hop. "Finding Freedom" — the dance piece —
 * sits at hop 2 behind `participated_in -> event`, so this arm does not answer
 * that question. Widening to two hops reaches 4,640 edges and bleeds across
 * speakers (Melanie's two-hop set contains Caroline's items), which is a worse
 * trade than missing it. Event-anchored recall is a separate arm's job.
 *
 * ADDITIVE by design: this runs alongside the normal ranked results and never
 * replaces them. Routing retrieval through the graph instead of similarity was
 * measured at 15.5 points WORSE (62.4% vs 77.9%), so the graph earns its place
 * as a supplement, not a substitute.
 *
 * ONE hop, deliberately. Two hops reaches 4,640 edges and bleeds across
 * speakers — Melanie's two-hop set contains Caroline's items — so depth buys
 * noise rather than recall.
 *
 * Returns VALUES, not memories: a few hundred tokens instead of the tens of
 * thousands the source memories would cost, and complete instead of truncated.
 * Fail-soft: any error yields an empty list and the caller is unaffected.
 */
async function enumerateSubjectValues(params: {
    force?: boolean
    platformId: string
    projectId: string | null
    query: string
    /** Verb lemmas spaCy pulled from the QUESTION — same vocabulary that
     *  produced the graph's predicates, which is what makes this general. */
    queryPredicates: string[]
    limit: number
    log: FastifyBaseLogger
}): Promise<string[]> {
    // `force` lets a per-project setting enable the arm where the env gate is
    // off. Without it the project toggle can only ever turn the arm DOWN, which
    // makes the measurement it exists for impossible to run.
    if (!params.force && !subjectEnumerationEnabled()) {
        return []
    }
    const { platformId, projectId, query, queryPredicates, limit, log } = params
    try {
        const ds = databaseConnection()
        // Resolve the subject from the query text. Restricted to `person`
        // because this arm is about people; without the type filter a topic word
        // in the question resolves as the subject and the walk wanders.
        //
        // POSSESSIVES MATTER MORE THAN THEY LOOK. Splitting on a class that keeps
        // the apostrophe leaves "gina's" as one token, which never equals the
        // entity "Gina" — so the arm silently failed on exactly the phrasing
        // subject questions use most ("What was Gina's favourite…", "What is
        // Melanie's job?"). Measured: it fired on "…is Jon looking for" and not
        // on either Gina question. Both the raw token and its possessive-stripped
        // form are offered to the lookup.
        const raw = query
            .toLowerCase()
            .split(/[^a-z0-9']+/i)
            .filter((w) => w.length > 2)
        const words = [...new Set(raw.flatMap((w) => {
            const bare = w.replace(/'s$/, '').replace(/'$/, '')
            return bare === w ? [w] : [w, bare]
        }))].filter((w) => w.length > 2)
        if (words.length === 0) return []

        const subjects = await ds.query(
            `SELECT "id" FROM "memory_entity"
              WHERE "platformId" = $1
                AND ($2::text IS NULL OR "projectId" = $2)
                AND "type" = 'person'
                AND lower("canonicalName") = ANY($3::text[])
              LIMIT 4`,
            [platformId, projectId, words],
        ) as Array<{ id: string }>
        if (subjects.length === 0) return []

        // Which predicates does this subject actually have? Narrowing against
        // reality rather than a global vocabulary is what keeps the match honest
        // when a corpus uses `depends_on` instead of `likes`.
        const subjectIds = subjects.map((s) => s.id)
        const availableRows = await ds.query(
            `SELECT DISTINCT "predicate" FROM "memory_edge"
              WHERE "subjectId" = ANY($1::text[])
                AND ("validTo" IS NULL OR "validTo" > now())`,
            [subjectIds],
        ) as Array<{ predicate: string }>
        const available = availableRows
            .map((r) => r.predicate)
            .filter((p) => !CLASSIFICATION_PREDICATES.has(p))
        if (available.length === 0) return []

        const chosen = predicatesForQuestion(queryPredicates, query, available)

        // One hop out, distinct objects, ordered by the chosen predicates.
        //
        // MAX_VALUE_CHARS is the difference between an aggregate and a transcript.
        // `objectLiteral` can hold an entire conversational turn — the graph
        // canvas never shows these because both graph APIs filter
        // `objectId IS NOT NULL`, so the junk is invisible until you read
        // literals too. Unfiltered, one subject's enumeration came back as 5,475
        // characters opening with "Absolutely Jon. I'm always here to cheer you
        // on...". A value is a NAME; anything sentence-length is a turn that the
        // similarity arm already retrieves properly.
        const MAX_VALUE_CHARS = 64
        // Dedup by value INSIDE, rank by RELEVANCE outside.
        //
        // This was a single `SELECT DISTINCT ON (value) ... ORDER BY value, ord`.
        // That sorts alphabetically and lets `ord` break ties only WITHIN an
        // identical value, so the predicate ranking did essentially nothing and
        // the LIMIT truncated the ALPHABET rather than the tail of a relevance
        // list.
        //
        // Measured on a real question ("When did John and James meet at McGee's
        // bar?"): of 152 enumerated values, 119 began with "a", and the list
        // opened '15th', '2022-04-27', '2022-06-09'. The subject arm was serving
        // an alphabetical slice of the subject's facts — the most likely reason
        // it measured null on both LOCOMO and LongMemEval despite firing on
        // ~99% of questions.
        //
        // Postgres requires DISTINCT ON's expression to lead its own ORDER BY,
        // so the relevance sort cannot go in the same select — hence the wrap.
        // The inner ORDER BY keeps `ord` ascending so DISTINCT ON retains the
        // BEST-ranked row per value, not an arbitrary one.
        const rows = await ds.query(
            `SELECT value FROM (
               SELECT DISTINCT ON (value) value, ord FROM (
                 SELECT COALESCE(e."objectLiteral", o."canonicalName") AS value,
                        array_position($2::text[], e."predicate") AS ord
                   FROM "memory_edge" e
                   LEFT JOIN "memory_entity" o ON o."id" = e."objectId"
                  WHERE e."subjectId" = ANY($1::text[])
                    AND e."predicate" = ANY($2::text[])
                    AND (e."validTo" IS NULL OR e."validTo" > now())
                    AND COALESCE(e."objectLiteral", o."canonicalName") IS NOT NULL
                    AND length(COALESCE(e."objectLiteral", o."canonicalName")) <= ${MAX_VALUE_CHARS}
               ) t
               ORDER BY value, ord NULLS LAST
             ) d
             ORDER BY d.ord NULLS LAST, d.value
             LIMIT $3`,
            [subjectIds, chosen, limit],
        ) as Array<{ value: string }>

        return rows.map((r) => r.value).filter((v) => typeof v === 'string' && v.length > 0)
    }
    catch (err) {
        // Never fail a search because an enrichment arm could not run.
        log.warn({ err }, 'subject enumeration failed — serving ranked results only')
        return []
    }
}

function computeMemoryScore(
    memory: {
        scope: MemoryScope
        importance: number
        similarity: number
        learnedAt: string | null
        lastAccessedAt?: string | null
        accessCount?: number | null
        positiveRatingCount?: number | null
        negativeRatingCount?: number | null
    },
    nowMs: number,
): number {
    // Env override wins when set, so the blend can be swept in a controlled run
    // without a deploy per arm. Null (the normal case) keeps the per-scope prior.
    const weights = scoreWeightsOverride()
        ?? SCOPE_WEIGHTS[memory.scope]
        ?? SCOPE_WEIGHTS[MemoryScope.PROJECT]
    // Prefer lastAccessedAt — a memory that's been re-read recently is
    // more "live" than one merely learned recently. Falls back to
    // learnedAt for callers that don't load the column.
    const recencyAnchor = memory.lastAccessedAt ?? memory.learnedAt
    const recency = computeRecency(recencyAnchor, nowMs)
    const importanceNormalized = Math.max(0, Math.min(1, memory.importance / 10))
    const similarity = Math.max(0, Math.min(1, memory.similarity))
    const base = weights.recency * recency
        + weights.importance * importanceNormalized
        + weights.similarity * similarity
    // Hebbian reinforcement: small saturating multiplicative bonus for
    // frequently-recalled memories. Conservative by design (≤ +25%).
    const reinforcement = computeReinforcement(memory.accessCount)
    // Human-feedback trust: bounded multiplicative modifier, exactly 1.0 for
    // any memory nobody has rated. See the TRUST_* block above for why it
    // lands here rather than in the hybrid blend or the RRF fusion.
    const trust = trustMultiplier(memory.positiveRatingCount, memory.negativeRatingCount)
    return base * (1 + REINFORCEMENT_ALPHA * reinforcement) * trust
}

/**
 * Fire-and-forget bump of `lastAccessedAt` (and `accessCount`) for the
 * returned memory IDs. Used by every retrieval surface so the recency AND
 * Hebbian reinforcement components of the scorer reflect actual usage,
 * not just creation time. Never throws — a failed bump just means the
 * next search ranks slightly differently.
 *
 * The accessCount increment rides in the SAME single UPDATE that bumps
 * lastAccessedAt — one statement, one round-trip — so it adds no latency
 * to the recall hot path.
 */
function bumpLastAccessed(memoryIds: string[], log: FastifyBaseLogger): void {
    if (memoryIds.length === 0) return
    const ds = databaseConnection()
    ds.query(
        'UPDATE "clawdbot_memory_item" SET "lastAccessedAt" = now(), "accessCount" = "accessCount" + 1 WHERE "id" = ANY($1::text[])',
        [memoryIds],
    ).catch((err) => log.debug({ err, count: memoryIds.length }, 'lastAccessedAt bump failed (non-fatal)'))
}

// Over-fetch multiplier: pull this many candidates relative to the
// caller's requested limit before scoring + re-sorting. 3x balances
// "good chance the right answer is in the candidate set" against
// "don't drag huge result sets back from the DB."
const SCORE_OVERFETCH_MULTIPLIER = 3

// ─── Candidate column list ───────────────────────────────────────────
//
// `search` assembles its page from seven separate SELECTs — the dense arm plus
// six additive arms (date window, fact date, temporal variant, dep boost, KG
// fetch, KG fact). Every one of them must return the same shape, because they
// all flow through `toCandidate` into one `candidates` array and one scorer.
//
// That list was copied seven times. Adding a column the scorer reads meant
// finding all seven and getting all seven right, and the file already carries
// the scar from the last time a per-arm copy drifted: `statusClause` hard-coded
// `$3` in the arms, every additive arm fetched zero rows, and it invalidated a
// run of A/B results before anyone noticed. Naming the list once makes that
// class of drift unrepresentable.
//
// THE DATED SPLIT IS PRE-EXISTING, NOT A CHOICE MADE HERE. Two arms (dep boost,
// KG fetch) never selected validFrom/validTo, so their candidates always read
// as out-of-window in the date-scoped narrowing below. That is a real latent
// inconsistency — but fixing it changes which rows the narrowing reserves, and
// bundling a ranking change into a mechanical de-duplication is how you get an
// A/B you cannot interpret. Preserved exactly as-is here; worth its own
// measured change.
const CANDIDATE_COLUMNS = `"id", "chatbotId", "locationId", "type", "content", "category",
                           "importance", "source", "chatIdentityId",
                           "scope", "status", "confidence", "learnedAt", "lastAccessedAt",
                           "accessCount", "positiveRatingCount", "negativeRatingCount",
                           "metadata", "speaker", "sessionKey"`

// validFrom is WHEN THE CONTENT HAPPENED; learnedAt is when we stored it.
// Returning only the latter leaves every date-aware consumer blind: a 2023
// conversation ingested today looks like it happened today. Measured cost on
// LOCOMO temporal, where the answerer had to resolve "when did X happen" from
// ingest timestamps: 24.5% against a category norm near 86%.
const CANDIDATE_COLUMNS_DATED = `${CANDIDATE_COLUMNS}, "validFrom", "validTo"`

/**
 * Fire-and-forget knowledge-graph extraction (Phase C). Honors the platform
 * env var (`AP_MEMORY_ENTITY_EXTRACTION_ENABLED`) AND the per-project
 * `memoryExtractionDisabled` metadata flag.
 *
 * Failures are logged at WARN so they're visible in standard log scrapers.
 * The recurring `MEMORY_GRAPH_BACKFILL_SWEEP` job (memory-housekeeping) is
 * the eventual-consistency net — any memory missed here will be picked up
 * by the next sweep. Extraction must never fail the surrounding memory
 * create regardless of cause.
 */
/**
 * Phase 3i — emit lifecycle events for the new memory via Rust gRPC.
 * Covers:
 *   - behavior_pattern → pattern.emerged (+ risk.fired / segment.changed
 *     for declining_engagement / rfm_segment)
 *   - consent record   → consent.changed
 *
 * Fire-and-forget; never blocks the create call. The Rust engine runs
 * the alert evaluator inside emit_event so this single call also
 * triggers any matching user-defined alerts.
 */
function emitMemoryLifecycleEvent(
    saved: ClawdbotMemoryItem,
    platformId: string,
    projectId: string | null,
    log: FastifyBaseLogger,
): void {
    if (!projectId) return
    const md = (saved.metadata ?? {}) as Record<string, unknown>
    const subject = md.subject as { kind: string, externalId: string } | undefined
    if (!subject) return

    void (async () => {
        const { memoryClient } = await import('../../memory-client')
        const tenant = { platformId, projectId }

        const emit = (params: {
            eventType: string
            severity: 'info' | 'warn' | 'critical'
            payload: Record<string, unknown>
            sourcePatternId?: string
        }) =>
            memoryClient.emitEvent(
                {
                    eventType: params.eventType,
                    subject: { kind: subject.kind, externalId: subject.externalId },
                    severity: params.severity,
                    payloadJson: JSON.stringify(params.payload),
                    sourceMemoryIds: (md.sourceMemoryIds as string[]) ?? [],
                    sourcePatternId: params.sourcePatternId,
                    platformId,
                    projectId,
                },
                tenant,
            ).catch((err) => log.debug({ err, eventType: params.eventType }, 'lifecycle emit failed'))

        if (saved.type === MemoryItemType.BEHAVIOR_PATTERN) {
            const patternKind = (md.patternKind as string) ?? 'unknown'
            await emit({
                eventType: 'pattern.emerged',
                severity: 'info',
                payload: { patternKind, summary: saved.content },
                sourcePatternId: saved.id,
            })

            if (patternKind === 'declining_engagement') {
                await emit({
                    eventType: 'risk.fired',
                    severity: 'warn',
                    payload: { riskKind: 'declining_engagement', gapDays: md.gapDaysSinceLast ?? null },
                    sourcePatternId: saved.id,
                })
            }

            if (patternKind === 'rfm_segment') {
                const segment = (md.segment as string) ?? null
                await emit({
                    eventType: 'segment.changed',
                    severity: 'info',
                    payload: { segment },
                    sourcePatternId: saved.id,
                })
                if (
                    segment === 'at_risk_high_value' ||
                    segment === 'cant_lose_them' ||
                    segment === 'high_value_lapsed'
                ) {
                    await emit({
                        eventType: 'risk.fired',
                        severity: segment === 'cant_lose_them' ? 'critical' : 'warn',
                        payload: { riskKind: `rfm_${segment}` },
                        sourcePatternId: saved.id,
                    })
                }
            }
        }

        if (saved.type === MemoryItemType.CONSENT) {
            await emit({
                eventType: 'consent.changed',
                severity: 'info',
                payload: { optedOut: Boolean(md.optedOut), reason: md.reason ?? null },
            })
        }
    })().catch(() => undefined)
}

/**
 * Write the dep-key columns for a newly created memory.
 *
 * `depSp` / `depPo` / `depPredicates` / `depNouns` are what the KG boost and the
 * KG fetch arm join on. Until now NOTHING wrote them on a write path — only
 * `dep-backfill-service` did — so a freshly seeded brain had an inert KG and
 * nothing said so: the boost still ran, it just matched zero rows. Measured on a
 * 6,010-memory corpus written through this path, every search logged
 * `depBoostHits: 0` while reporting success. The backfill stays as the REPAIR
 * path; it should not be the only path.
 *
 * Deliberately mirrors the backfill's inputs so the two cannot drift: raw
 * `content`, and no speaker argument, because the sidecar resolves the speaker
 * from the `[2022-01-23] Joanna:` turn prefix itself. Same input, same keys.
 *
 * NULL vs empty array is load-bearing. The backfill's work queue is
 * `depPredicates IS NULL`, so:
 *   - parse succeeded, no keys found -> write EMPTY arrays, or the backfill
 *     re-parses this row forever
 *   - parse FAILED (sidecar down)     -> leave NULL, so the backfill repairs it
 *
 * Best-effort by design: a memory that stored correctly must not be rejected
 * because an optional enrichment was unavailable.
 */
/**
 * Exported for the temporal-annotation backfill: dependency keys are derived
 * from `content`, so any pass that rewrites content must refresh them or the KG
 * describes a sentence that no longer exists.
 */
export async function writeDepKeys(id: string, content: string, log: FastifyBaseLogger): Promise<void> {
    if (!isDepParseConfigured()) {
        return
    }
    try {
        // Pass the SPEAKER. The parser has always accepted one and this path
        // has never sent it, which its own notes say is expensive: memory
        // subjects are 77.5% pronouns, and "without the turn's speaker the
        // subject side of every key fails to match. Supplying it took
        // subject+verb match rate from 7.8% to 44.3%."
        //
        // The speaker is the first token of nearly every stored memory
        // ("John: I've been playing for a month now"), so this is information
        // we already hold.
        const keys = await parseDepKeys(content, log, parseSpeaker(content) ?? undefined)
        if (keys == null) {
            // Parse failed — leave the columns NULL so the backfill picks it up.
            return
        }
        await databaseConnection().query(
            `UPDATE "clawdbot_memory_item"
                SET "depSp" = $2::text[], "depPo" = $3::text[],
                    "depPredicates" = $4::text[], "depNouns" = $5::text[]
              WHERE "id" = $1`,
            [id, keys.sp, keys.po, keys.predicates, keys.nouns],
        )

        // AND PUT THE PARSE IN THE GRAPH.
        //
        // Storing the columns and stopping is what made every typed edge in the
        // corpus a product of the backfill cron rather than of ingestion. A
        // memory written through the API had a parse and no graph until a sweep
        // happened to reach it, so the KG reflected when the cron last ran
        // instead of what was ingested — and a "clean ingestion" could not
        // demonstrate anything, because the interesting half of the write
        // happened hours later, somewhere else.
        //
        // Same function the sweep calls, so the two cannot drift.
        await writeDepEdgesForMemory({ id, sp: keys.sp, po: keys.po }, log)
    }
    catch (err) {
        log.warn({ err, memoryId: id }, 'dep-key write failed — backfill will repair')
    }
}

function triggerGraphExtraction(
    saved: ClawdbotMemoryItem,
    platformId: string,
    projectId: string | null,
    log: FastifyBaseLogger,
): void {
    void (async () => {
        try {
            // Structural graph (P1, #211): deterministic, NO LLM. Runs for
            // structured items regardless of the extraction toggles — a
            // graphMode:'structural' source gets its KG for free and never
            // triggers claude-haiku. If it handled the item, we're done.
            if (await buildStructuralGraphForItem({ item: saved, platformId, projectId, log })) return

            // LLM extraction — gated by the global + per-project flags. This is
            // the last-ditch path for unstructured free text (graphMode:'llm').
            if (!isMemoryExtractionEnabled()) return
            if (!(await isMemoryExtractionEnabledForProject(projectId))) return
            await memoryGraphService(log).extractFromMemory({
                memoryId: saved.id,
                content: saved.content,
                platformId,
                projectId,
                brainId: saved.brainId ?? undefined,
                chatbotId: saved.chatbotId ?? undefined,
                chatIdentityId: saved.chatIdentityId ?? undefined,
                locationId: (saved as unknown as { locationId?: string }).locationId,
                scope: saved.scope,
            })
        }
        catch (err) {
            log.warn(
                { err, memoryId: saved.id, projectId, platformId },
                'Memory extraction failed (sweep will retry)',
            )
        }
    })()
}

/**
 * True when the active connection is Postgres or PGlite — both ship
 * `tsvector`, `ts_rank_cd`, and the GIN index types we need for the BM25
 * blend. Legacy SQLite falls through to the vector-only path.
 */
function isPostgresLikeDb(): boolean {
    const t = databaseConnection().options.type as string
    return t !== 'sqlite' && t !== 'sqlite3' && t !== 'better-sqlite3'
}

// Re-export from the pure helpers module so callers (and unit tests) can
// pull the scope-adaptive blend without importing the whole service file.
export { adaptiveAlphaForScope, DEFAULT_HYBRID_ALPHA } from './hybrid-blend'

// ─── Service ─────────────────────────────────────────────────────────

export const agentMemoryService = (log: FastifyBaseLogger) => ({

    /**
     * Create a memory item with automatic impact classification, scope inference,
     * and confirmation workflow.
     */
    /**
     * Bulk import. One request, N memories, batched end to end.
     *
     * Single-row writes measured 383ms p50 (~2.6/sec serial, 1.25/sec under
     * load): 100k memories is ~22 hours. Almost none of that is GPU time — it
     * is per-request overhead paid N times. So this batches the three things
     * that dominate:
     *
     *   embeddings  the embed box already accepts a LIST and returns `vectors`;
     *               we were sending one text per request and reading vectors[0]
     *   dep keys    the spaCy sidecar already exposes /parse_batch, and dep keys
     *               are otherwise NOT written on create at all — they arrive via
     *               a backfill, which is why a freshly seeded brain has an inert
     *               KG until someone remembers to run one
     *   the INSERT  one multi-row statement instead of N
     *
     * Quota is checked ONCE for the batch rather than per row.
     *
     * `extract` defaults to FALSE and that is deliberate. Graph extraction is
     * fire-and-forget per memory, so a naive bulk import would silently spawn N
     * background LLM calls: the request returns fast and the bill arrives later.
     * Our own re-extraction of 6,076 memories took 100 minutes. Enriching a
     * seeded brain should be an explicit, costed decision.
     */
    async createBulk(params: {
        platformId: string
        projectId: string | null
        items: Array<{
            content: string
            type?: string
            scope?: string
            brainId?: string | null
            category?: string | null
            importance?: number
            source?: string | null
            metadata?: Record<string, unknown> | null
            occurredAt?: string | null
            chatIdentityId?: string | null
        }>
        extract?: boolean
    }): Promise<{ created: number, failed: number, ids: string[], embedded: number, depKeyed: number }> {
        const { platformId, projectId, items } = params
        if (items.length === 0) return { created: 0, failed: 0, ids: [], embedded: 0, depKeyed: 0 }

        // ONE quota check for the batch, charged for the whole batch.
        await floByteBillingService(log).checkQuota(platformId, PlatformUsageMetric.MEMORY_ITEMS)

        const texts = items.map((i) => i.content)

        // Batch embed + batch dep-parse concurrently: they are independent
        // network calls to different services.
        const boxUrl = process.env.AP_MEMORY_EMBED_URL
        const [vectors, depKeys] = await Promise.all([
            boxUrl
                ? embedManyViaRemoteBox(boxUrl, texts, log)
                : Promise.all(texts.map((t) => generateEmbeddingForText(platformId, t, log))),
            parseDepKeysBatch(texts, log),
        ])

        // A row with no embedding is invisible to dense retrieval, and the bulk
        // path has no backfill to repair it later. Storing it anyway would report
        // `created: N, failed: 0` for a brain that then answers nothing — which
        // is exactly what happened: a saturated embed box timed out on 127 of 131
        // batches and 2,749 rows were written with NULL vectors, all reported as
        // success. Fail the request instead, so the caller retries rather than
        // discovering it at query time.
        const missing = vectors.reduce<number>((n, v) => (v ? n : n + 1), 0)
        if (missing > 0) {
            log.error({ missing, total: texts.length }, 'bulk import: embeddings missing — refusing to store unretrievable rows')
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: {
                    message: `bulk import aborted: ${missing} of ${texts.length} items could not be embedded. `
                        + 'Storing them would create memories that no search can return. '
                        + 'Retry with a smaller batch, or once the embedding service has capacity.',
                },
            })
        }

        const ds = databaseConnection()
        const ids: string[] = []
        const rows: string[] = []
        const vals: unknown[] = []
        let embedded = 0
        let depKeyed = 0
        let p = 1
        items.forEach((it, i) => {
            const id = apId()
            ids.push(id)
            const vec = vectors[i] ?? null
            if (vec) embedded++
            const dk = depKeys?.[i] ?? null
            if (dk && (dk.sp.length + dk.po.length + dk.predicates.length + dk.nouns.length) > 0) depKeyed++
            rows.push(`($${p++}, now(), now(), $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++},`
                // 8 placeholders here, not 7: importance, source, chatIdentityId,
                // METADATA, embedding, scope, status, confidence. Metadata was in the
                // column list with no expression, so every bulk INSERT died on
                // "more target columns than expressions" — a runtime SQL error the
                // TypeScript build cannot see, which is why this shipped green.
                + ` $${p++}, $${p++}, $${p++}, $${p++}, $${p++}::vector, $${p++}, $${p++}, $${p++},`
                + ` 0, COALESCE($${p++}::timestamptz, now()), NULL, now(), now(),`
                + ` $${p++}::text[], $${p++}::text[], $${p++}::text[], $${p++}::text[])`)
            vals.push(
                id, platformId, projectId, it.brainId ?? null, it.type ?? 'fact',
                it.content, it.category ?? null, it.importance ?? 5, it.source ?? null,
                it.chatIdentityId ?? null, it.metadata ? JSON.stringify(it.metadata) : null,
                vec ? `[${vec.join(',')}]` : null,
                it.scope ?? MemoryScope.PROJECT, MemoryStatus.CONFIRMED, 0.7,
                it.occurredAt ?? null,
                dk?.sp ?? [], dk?.po ?? [], dk?.predicates ?? [], dk?.nouns ?? [],
            )
        })

        try {
            await ds.query(
                `INSERT INTO "clawdbot_memory_item" (
                    "id", "created", "updated", "platformId", "projectId", "brainId", "type",
                    "content", "category", "importance", "source", "chatIdentityId", "metadata",
                    "embedding", "scope", "status", "confidence",
                    "negativeRatingCount", "validFrom", "validTo", "learnedAt", "lastAccessedAt",
                    "depSp", "depPo", "depPredicates", "depNouns"
                 ) VALUES ${rows.join(', ')}`,
                vals,
            )
        }
        catch (err) {
            log.error({ err, count: items.length }, 'bulk import INSERT failed')
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `bulk import failed: ${err instanceof Error ? err.message : String(err)}` },
            })
        }

        // Opt-in only — see the note above on fire-and-forget LLM cost.
        if (params.extract === true) {
            for (const id of ids) {
                const saved = await memoryRepo().findOneBy({ id })
                if (saved) triggerGraphExtraction(saved, platformId, projectId, log)
            }
        }

        log.info({ count: items.length, embedded, depKeyed, extract: params.extract === true },
            'bulk import complete')
        return { created: ids.length, failed: 0, ids, embedded, depKeyed }
    },

    async create(params: {
        projectId: string | null
        platformId: string
        request: CreateMemoryItemRequest
        /** Optional caller-supplied id. Used by the async ingest queue so a
         * retried job upserts the same row instead of minting a duplicate.
         * Defaults to a fresh apId() for the normal synchronous path. */
        id?: string
    }): Promise<ClawdbotMemoryItem> {
        const { projectId, platformId, request: incomingRequest } = params
        // INGEST-TIME TEMPORAL ANNOTATION.
        //
        // Done here, before anything reads `content`, so the annotated text is
        // what gets embedded, dep-parsed, graph-extracted and stored — one
        // resolution, every downstream consumer.
        //
        // We hold both halves of the answer at this moment and today we discard
        // the combination: content "I've been playing for a month now" with
        // validFrom 2022-03-27 IS "February 2022", which is the gold answer to
        // a question we currently get wrong by naming the date stamped on a
        // different memory. Resolving here fixes RETRIEVAL (the turn gains a
        // date it never had, and never said "drums") and ANSWERING (no
        // arithmetic left to do) in one move.
        //
        // Annotation only ever appends, so if it is wrong the original sentence
        // is still there verbatim to see it by.
        const eventTimeIso = resolveEventTime(incomingRequest)
        // Structured axes, derived from what the write already knows.
        //
        // A memory carries ten fields that could scope a search, and measured
        // over one benchmark conversation exactly ONE has usable variation
        // (validFrom, 19 values); sessionKey, locationId, chatbotId,
        // chatIdentityId, subjectContactId and category are 0% populated and
        // brainId/scope/type are constant. So every question has to be answered
        // by embedding similarity, because there is nothing else to slice by —
        // "everything John said in that session" is not a query this store can
        // express.
        //
        // Both of these are free: the speaker leads the content, and the
        // session is the day the turn belongs to.
        const derivedSpeaker = parseSpeaker(incomingRequest.content)
        const derivedSessionKey = deriveSessionKey({
            supplied: incomingRequest.sessionKey,
            validFrom: eventTimeIso ?? null,
        })
        const annotatedContent = await annotateRelativeDates(
            incomingRequest.content,
            eventTimeIso ? new Date(eventTimeIso) : null,
            log,
        )
        const request = {
            ...incomingRequest,
            content: annotatedContent,
            sessionKey: derivedSessionKey ?? incomingRequest.sessionKey,
        }

        // Free-tier memory cap. checkQuota reads PlatformPlan.memoryItemsLimit
        // and the current count from the agent_memory_item table; throws
        // QUOTA_EXCEEDED if the platform is at or past its cap. Skipped on
        // COMMUNITY edition. Per project_thinkfleet_memory_plan_and_sync.md
        // the free SaaS tier matches the local 500-item cap.
        await floByteBillingService(log).checkQuota(platformId, PlatformUsageMetric.MEMORY_ITEMS)

        // Lago meter gate: events_ingested period-to-date vs included_monthly.
        // Throws QUOTA_EXCEEDED tagged with MEMORY_EVENTS_INGESTED when over.
        const quota = memoryQuotaService(log)
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.EVENTS_INGESTED,
            meter: MemoryMeter.EVENTS_INGESTED,
            metric: PlatformUsageMetric.MEMORY_EVENTS_INGESTED,
        })
        // Fire-and-forget meter report. Overcounting on rare downstream failure
        // is acceptable vs the alternative of missing billable events.
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.EVENTS_INGESTED,
            properties: projectId ? { project_id: projectId } : undefined,
        })

        const id = params.id ?? apId()
        const scope = determineScopeFromRequest(request)
        const impact = request.impact ?? classifyImpact(request.content, request.source as MemoryItemSource | undefined)
        const status = determineInitialStatus(impact, request.source as MemoryItemSource | undefined)
        const confidence = determineConfidence(request.source as MemoryItemSource | undefined)
        // Auto-classify the memory type when the caller didn't specify one
        // (the ingest "Auto" path). An explicit type always wins.
        const memoryType = request.type ?? classifyType(request.content)

        // Phase 2b — gRPC write cutover. When MEMORY_GRPC_ENABLED is set,
        // route the durable write through the Rust memory-retrieve
        // service. Reads still go through TypeORM because both sides
        // operate on the same `clawdbot_memory_item` Postgres table.
        // The gRPC handler returns the saved item; we round-trip back
        // to TypeORM by id to materialize a full ClawdbotMemoryItem with
        // all the fields the proto doesn't carry yet (impact, confirmed*,
        // negativeRatingCount, etc. — engine populates defaults).
        if (grpcWritesEnabled()) {
            await memoryClient.save(
                {
                    id,
                    platformId,
                    projectId: projectId ?? undefined,
                    locationId: request.locationId ?? undefined,
                    agentId: request.chatbotId ?? undefined,
                    userId: request.chatIdentityId ?? undefined,
                    sessionId: request.sessionKey ?? undefined,
                    kind: memoryType,
                    content: request.content,
                    category: request.category ?? undefined,
                    importance: request.importance ?? 5,
                    source: request.source ?? undefined,
                    metadataJson: request.metadata ? JSON.stringify(request.metadata) : undefined,
                    scope: scopeToProto(scope),
                    status: statusToProto(status),
                    confidence,
                    validFrom: resolveEventTime(request) ?? undefined,
                    validTo: undefined,
                },
                { platformId, projectId: projectId ?? undefined, userId: request.chatIdentityId ?? undefined },
            )
            // The gRPC SaveRequest proto does not carry brainId, so the engine
            // writes the row untagged. Tag it here in Postgres — brainId is what
            // divides a brain's content from working memory, and the list/filter
            // path reads it from Postgres (not the engine). One indexed UPDATE
            // by PK. (Proper fix: add brain_id to the proto + engine — tracked
            // as a follow-up; this keeps brain tagging correct meanwhile.)
            if (request.brainId) {
                await memoryRepo().update({ id }, { brainId: request.brainId })
            }
            const savedViaGrpc = await memoryRepo().findOneByOrFail({ id })
            // The gRPC branch returns here, so the post-save processing below
            // (graph extraction, lifecycle events) never ran on the primary
            // write path — that's why brain KGs were empty. Build the graph
            // now. For structured items this is the deterministic, no-LLM
            // structural builder; unstructured LLM extraction stays gated by
            // the global + per-project flags inside triggerGraphExtraction.
            // ORDER MATTERS. This ran graph extraction FIRST and wrote the dep
            // keys after, so anything downstream that reads depSp/depPo saw
            // NULLs on a freshly created memory. Parse first, then build.
            await writeDepKeys(savedViaGrpc.id, savedViaGrpc.content, log)
            triggerGraphExtraction(savedViaGrpc, platformId, projectId, log)
            return savedViaGrpc
        }

        // Async embedding pipeline (env-gated, default OFF). When enabled, we
        // skip the blocking embedding call on the write path and queue a
        // background job to backfill the embedding column. Searches that
        // require similarity will fall back to text search until the
        // backfill lands. Trades a brief retrieval gap for ~200-500ms saved
        // per write.
        const asyncEmbedding = process.env.AP_MEMORY_ASYNC_EMBEDDING === 'true'

        const embedding = asyncEmbedding
            ? null
            : await generateEmbeddingForText(platformId, request.content, log)
        const embeddingStr = embedding ? `[${embedding.join(',')}]` : null

        if (embeddingStr) {
            try {
                const ds = databaseConnection()
                await ds.query(
                    `INSERT INTO "clawdbot_memory_item" (
                        "id", "created", "updated", "platformId", "projectId",
                        "locationId", "chatbotId", "type", "content", "category",
                        "importance", "source", "sessionKey", "chatIdentityId", "metadata",
                        "embedding", "scope", "status", "confidence", "impact",
                        "negativeRatingCount", "validFrom", "validTo", "learnedAt", "lastAccessedAt",
                        "speaker"
                    ) VALUES (
                        $1, now(), now(), $2, $3,
                        $4, $5, $6, $7, $8,
                        $9, $10, $11, $12, $13,
                        $14::vector, $15, $16, $17, $18,
                        0, COALESCE($19::timestamptz, now()), NULL, now(), now(),
                        $20
                    )`,
                    [
                        id,
                        platformId,
                        projectId,
                        request.locationId ?? null,
                        request.chatbotId ?? null,
                        memoryType,
                        request.content,
                        request.category ?? null,
                        request.importance ?? 5,
                        request.source ?? null,
                        request.sessionKey ?? null,
                        request.chatIdentityId ?? null,
                        request.metadata ? JSON.stringify(request.metadata) : null,
                        embeddingStr,
                        scope,
                        status,
                        confidence,
                        impact,
                        request.validFrom ?? null,
                        derivedSpeaker,
                    ],
                )
                const saved = await memoryRepo().findOneByOrFail({ id })
                await writeDepKeys(saved.id, saved.content, log)
                return saved
            }
            catch (vectorErr) {
                log.warn({ err: vectorErr }, 'Vector INSERT failed for memory, falling back to TypeORM save without embedding')
            }
        }

        // Fallback: no embedding, or vector INSERT failed
        const nowIso = new Date().toISOString()
        const item = memoryRepo().create({
            id,
            platformId,
            projectId,
            brainId: request.brainId ?? null,
            locationId: request.locationId ?? null,
            chatbotId: request.chatbotId ?? null,
            type: memoryType,
            content: request.content,
            category: request.category ?? null,
            importance: request.importance ?? 5,
            source: request.source ?? null,
            sessionKey: request.sessionKey ?? null,
            chatIdentityId: request.chatIdentityId ?? null,
            metadata: request.metadata ?? null,
            embedding: null,
            scope,
            status,
            confidence,
            impact,
            negativeRatingCount: 0,
            supersededById: null,
            confirmedByUserId: null,
            confirmedAt: null,
            validFrom: resolveEventTime(request) ?? nowIso,
            validTo: null,
            learnedAt: nowIso,
            lastAccessedAt: nowIso,
        })
        const saved = await memoryRepo().save(item)

        // Async pipeline: queue backfill so the embedding lands soon after.
        // Best-effort — a failed enqueue is logged but does not fail the
        // write. The row is still useful (text search works); a future
        // sweep can pick up rows with NULL embeddings if needed.
        if (asyncEmbedding) {
            try {
                await systemJobsSchedule(log).upsertJob({
                    job: {
                        name: SystemJobName.MEMORY_EMBEDDING_BACKFILL,
                        data: { memoryItemId: id, platformId },
                        jobId: `embed-backfill-${id}`,
                    },
                    schedule: { type: 'one-time', date: dayjs() },
                })
            }
            catch (err) {
                log.warn({ err, memoryItemId: id }, 'Failed to enqueue embedding backfill (non-fatal)')
            }
        }

        // Phase C: fire-and-forget knowledge-graph extraction. Gated by env
        // var + per-project metadata flag; never blocks the create call.
        // Failures are logged at debug — extraction is best-effort.
        triggerGraphExtraction(saved, platformId, projectId, log)

        // Phase 3i: emit pattern.emerged / consent.changed when applicable.
        // Fire-and-forget; failures are swallowed inside emit().
        emitMemoryLifecycleEvent(saved, platformId, projectId, log)

        return saved
    },

    /**
     * Update a memory item. Re-embeds if content changes.
     */
    /**
     * Fetch one memory by id. Point-lookup counterpart to list()/search() —
     * without it, a caller holding a memory id (from a pattern's
     * sourceMemoryIds, an audit log, a webhook) had no way to resolve it and
     * had to scan pages of list() hoping the row was still on one.
     *
     * Scoped: a memory belonging to another project is a 404, not a leak.
     * Pass projectId = null for genuinely cross-scope admin reads.
     */
    /**
     * Reset the ranking inputs that RETRIEVAL ITSELF writes.
     *
     * `computeMemoryScore` reads `lastAccessedAt` (recency, weight 0.20) and
     * `accessCount` (Hebbian reinforcement, up to +25% multiplicative), and
     * `bumpLastAccessed` writes BOTH on every row a search returns. So the act
     * of searching re-weights the corpus for every later search — deliberate as
     * product behaviour, fatal to reproducible measurement.
     *
     * Measured: two runs of the SAME questions over the SAME corpus shared only
     * ~26% of their retrieved memories, including on questions whose score was
     * unchanged. Benchmark rows had reached accessCount 122 from a baseline of
     * 0. Every paired A/B before this was comparing against a moved target.
     *
     * After reset, `recency` falls back to `learnedAt` — fixed per memory — so
     * retrieval is deterministic for a given corpus.
     *
     * DESTRUCTIVE to real usage signal. Refuses to run unscoped unless dryRun.
     */
    async resetAccessStats(params: {
        platformId: string
        projectId: string | null
        brainIds?: string[]
        dryRun?: boolean
    }): Promise<{ scoped: boolean, matched: number, reset: number, dryRun: boolean }> {
        const { platformId, projectId, brainIds } = params
        const dryRun = params.dryRun ?? false
        const scoped = Array.isArray(brainIds) && brainIds.length > 0

        // Guard rail: clearing usage signal for an entire project is almost
        // never what someone means, and it is not recoverable.
        if (!scoped && !dryRun) {
            throw new Error(
                'resetAccessStats refuses to run unscoped: pass brainIds, or dryRun:true to preview',
            )
        }

        const ds = databaseConnection()
        const where: string[] = ['"platformId" = $1']
        const args: unknown[] = [platformId]
        if (projectId) {
            where.push(`"projectId" = $${args.length + 1}`); args.push(projectId) 
        }
        if (scoped) {
            where.push(`"brainId" = ANY($${args.length + 1}::text[])`); args.push(brainIds) 
        }
        const clause = where.join(' AND ')

        // "Never accessed" is lastAccessedAt == learnedAt, NOT null: the column
        // is `nullable: false`, so the scorer's `lastAccessedAt ?? learnedAt`
        // fallback is dead code and a NULL reset violates the constraint
        // (Postgres 23502, which is how this was caught).
        const [{ matched }] = await ds.query(
            `SELECT COUNT(*)::int AS matched FROM "clawdbot_memory_item"
              WHERE ${clause}
                AND ("lastAccessedAt" <> "learnedAt" OR "accessCount" > 0)`,
            args,
        ) as Array<{ matched: number }>

        if (dryRun) return { scoped, matched: Number(matched), reset: 0, dryRun: true }

        const res = await ds.query(
            `UPDATE "clawdbot_memory_item"
                SET "lastAccessedAt" = "learnedAt", "accessCount" = 0
              WHERE ${clause}
                AND ("lastAccessedAt" <> "learnedAt" OR "accessCount" > 0)`,
            args,
        )
        const reset = Array.isArray(res) && typeof res[1] === 'number' ? res[1] : Number(matched)
        return { scoped, matched: Number(matched), reset, dryRun: false }
    },

    async getOne(params: {
        id: string
        platformId: string
        projectId: string | null
        /**
         * Audience ids the CALLER holds, from `readableAudiences(principal)`.
         * Omitted means the caller holds nothing and can therefore read
         * unrestricted rows only — the same fail-safe default as `search`.
         */
        audience?: string[]
    }): Promise<ClawdbotMemoryItem> {
        const { id, platformId, projectId, audience } = params
        const item = await memoryRepo().findOneBy({ id })

        const visible =
            item != null &&
            item.platformId === platformId &&
            // PLATFORM-scoped memories carry no projectId and are visible to
            // every project on the platform.
            (projectId == null || item.projectId == null || item.projectId === projectId) &&
            // Row-level read access. A get-by-id hydrates the row outside any
            // SQL filter, so without this the id is a way around every
            // audience-restricted query — fetch by id what a search would not
            // return.
            isReadable(item.audience, audience ?? [])

        if (!visible) {
            // ENTITY_NOT_FOUND rather than a forbidden: a caller who may not
            // read this memory must not be able to learn that it exists, and
            // distinguishing the two answers is exactly how they would.
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'memory_item', entityId: id },
            })
        }
        return item
    },

    async update(params: {
        id: string
        platformId: string
        projectId: string | null
        request: UpdateMemoryItemRequest
    }): Promise<ClawdbotMemoryItem> {
        const { id, platformId, projectId, request } = params

        const existing = await memoryRepo().findOneByOrFail({ id })

        // Security: ensure memory belongs to the right scope
        if (projectId && existing.projectId && existing.projectId !== projectId) {
            throw new Error('Memory item does not belong to this project')
        }

        const updates: Partial<ClawdbotMemoryItem> = {}
        if (request.content !== undefined) updates.content = request.content
        if (request.category !== undefined) updates.category = request.category
        if (request.importance !== undefined) updates.importance = request.importance
        if (request.type !== undefined) updates.type = request.type
        if (request.status !== undefined) updates.status = request.status
        if (request.scope !== undefined) updates.scope = request.scope
        if (request.confidence !== undefined) updates.confidence = request.confidence
        if (request.metadata !== undefined) {
            // Persist both the jsonb column and the engine-compat metadataJson
            // string, exactly as create() does, so a re-rendered typed memory
            // round-trips on the retrieval hot path.
            updates.metadata = request.metadata ?? null
            ;(updates as Record<string, unknown>).metadataJson = request.metadata
                ? JSON.stringify(request.metadata)
                : null
        }

        // Re-embed if content changed
        if (request.content && request.content !== existing.content) {
            const embedding = await generateEmbeddingForText(platformId, request.content, log)
            if (embedding) {
                const embeddingStr = `[${embedding.join(',')}]`
                const ds = databaseConnection()
                await ds.query(
                    'UPDATE "clawdbot_memory_item" SET "embedding" = $1::vector, "updated" = now() WHERE "id" = $2',
                    [embeddingStr, id],
                )
            }
        }

        await memoryRepo().update({ id }, updates as any)
        return memoryRepo().findOneByOrFail({ id })
    },

    /**
     * Confirm or reject a pending memory item.
     */
    async setStatus(params: {
        id: string
        projectId: string | null
        status: MemoryStatus
        userId: string
    }): Promise<ClawdbotMemoryItem> {
        const { id, status, userId } = params

        const updates: Record<string, unknown> = { status }
        if (status === MemoryStatus.CONFIRMED) {
            updates.confirmedByUserId = userId
            updates.confirmedAt = new Date().toISOString()
        }

        await memoryRepo().update({ id }, updates)
        return memoryRepo().findOneByOrFail({ id })
    },

    /**
     * Supersede a memory with a newer version. Also sets `validTo` on
     * the old memory to "now" — this is what makes the bi-temporal
     * "what was true at time T" query work: superseded memories remain
     * queryable as historical state up to the moment they were replaced.
     */
    async supersede(params: {
        oldMemoryId: string
        newMemoryId: string
    }): Promise<void> {
        await memoryRepo().update(
            { id: params.oldMemoryId },
            {
                status: MemoryStatus.SUPERSEDED,
                supersededById: params.newMemoryId,
                validTo: new Date().toISOString(),
            },
        )
    },

    /**
     * Promote/demote a memory to a different scope level.
     * Creates a copy at the target scope.
     */
    async promote(params: {
        id: string
        platformId: string
        targetScope: MemoryScope
        targetProjectId: string | null
    }): Promise<ClawdbotMemoryItem> {
        const existing = await memoryRepo().findOneByOrFail({ id: params.id })

        const newItem = await agentMemoryService(log).create({
            projectId: params.targetProjectId,
            platformId: params.platformId,
            request: {
                type: existing.type,
                content: existing.content,
                category: existing.category ?? undefined,
                importance: existing.importance,
                source: MemoryItemSource.ADMIN_CREATED,
                scope: params.targetScope,
                metadata: {
                    promotedFrom: existing.id,
                    originalScope: existing.scope,
                },
            },
        })

        return newItem
    },

    /**
     * Semantic search across hierarchical memory scopes.
     * Searches platform → project → agent → user memories and merges results.
     *
     * PATENT NOTE: "Hierarchical Scoped Memory Retrieval for Multi-Tenant AI Agents"
     * — retrieves and merges memories across organizational hierarchy levels
     * (platform → project → agent → user) with scope-weighted relevance scoring,
     * enabling inherited institutional knowledge while preserving scope isolation.
     */
    async search(params: {
        projectId: string | null
        platformId: string
        query: string
        chatbotId?: string
        locationId?: string
        chatIdentityId?: string
        scope?: MemoryScope
        status?: MemoryStatus
        limit?: number
        // Skip the first N ranked hits. Results are scored *after* the
        // candidate pool comes back, so paging widens the pool (limit+offset)
        // and slices the ranked list — it can't push OFFSET into the SQL.
        offset?: number
        asOf?: string
        actor?: string
        // Hybrid retrieval (vector cosine + BM25 keyword blend). Defaults to
        // true on Postgres-like deployments. Set false to compare against the
        // legacy vector-only path (useful for benchmarking).
        useHybrid?: boolean
        // Override the scope-adaptive blend weight. 0 = BM25-only, 1 = vector.
        hybridAlpha?: number
        /**
         * Audience ids the CALLER holds, from `readableAudiences(principal)`.
         * Omitted means the caller holds nothing and sees unrestricted rows
         * only — deliberately fail-safe, so a call site that forgets to pass it
         * narrows access rather than widening it.
         */
        audience?: string[]
        // Brain isolation: when set, restrict results to this brain's memory
        // (strict — excludes untagged working memory). A consumer of a published
        // brain MUST pass this so a key entitled to brain A cannot read brain B
        // or the owner's untagged workspace memory. Owner callers omit it for
        // project-wide search (behavior unchanged).
        brainId?: string | null
        /**
         * Search by a caller-supplied embedding instead of embedding `query`.
         *
         * SUPPLEMENTS the query text, it does not replace it: `query` still
         * drives BM25, the dependency keys and the date window, so a caller
         * passes the REAL question here and a derived vector alongside it.
         *
         * Exists for query-side rewriting (HyDE): the model writes the
         * conversational turn that would answer the question, and the search
         * runs on that vector. Measured motivation — of the questions whose
         * gold memory retrieval never reaches, 100% of those memories ARE in
         * the store and 73 of 88 come back at rank 1 when queried with their
         * own text. Nothing is missing; the QUESTION simply does not look like
         * the MEMORY:
         *
         *   Q:    "When did John resume playing drums in his adulthood?"
         *   gold: "I've been playing for a month now, it's been tough but fun."
         *
         * Multiple hypotheses beat one (reaches 50 of 88 versus 37, gaining 13
         * and losing 0), but fusing their result LISTS with RRF wrecked the
         * ordering (top-10 fell 27 -> 21). Averaging their vectors into ONE
         * query keeps a single clean ranking, and that needs this parameter —
         * an average of embeddings cannot be expressed as a string.
         *
         * Deliberately NOT gated on a confidence trigger. Three candidate
         * signals were measured and all sit near chance: score gap (1.47x
         * lift), score spread (1.27x), category (2.22x on 6% of traffic).
         * Retrieval does not know when it has failed, so a caller that wants
         * this pays for it on every search.
         */
        queryVector?: number[]
        /**
         * Structured filters over the dependency keys spaCy already extracts.
         *
         * These four columns are written on every memory and, until now, no
         * caller could reach them: search accepted query/scope/status/brainId
         * and nothing else. So "memories where the subject is John and the verb
         * is play" was not expressible, and every question had to be answered
         * by embedding similarity because there was nothing else to slice by.
         *
         * That is not a small gap. Measured over one benchmark conversation,
         * exactly ONE field on a memory carries usable variation (the event
         * date); sessionKey, locationId, chatbotId, chatIdentityId,
         * subjectContactId and category are 0% populated and brainId, scope
         * and type are constant. The structure existed and was unreachable.
         *
         * Semantics: each filter is an OR within itself and an AND across
         * filters — `{ predicate: ['play','perform'], noun: ['drums'] }` means
         * (play OR perform) AND drums. Postgres array overlap does the OR.
         *
         * Key shapes differ per column and callers need to know which they are
         * matching: depSp holds `subject|verb` composites, depPo holds
         * `verb|object`, depPredicates holds bare verb lemmas and depNouns bare
         * noun lemmas.
         */
        depFilters?: {
            subjectVerb?: string[]
            verbObject?: string[]
            predicate?: string[]
            noun?: string[]
        }
        /**
         * Restrict to what a given person said.
         *
         * `speaker` is populated on every memory whose text opens "Name: ..."
         * and was, until now, written and never read. "Everything John said" is
         * the most obvious question a conversational store should be able to
         * express and it could not be asked.
         */
        speaker?: string[]
        /**
         * Restrict to one or more sessions, as `d:YYYY-MM-DD` keys.
         *
         * Derived from (brainId, validFrom) at write time. Median 11 memories
         * per session, max 35 — so this is the difference between reading a
         * conversation and searching a corpus.
         */
        sessionKey?: string[]
        /**
         * AUTOMATIC-RECALL CALLERS ONLY — see `isTrivialPrompt`.
         *
         * Returns an empty page for a query with no semantic signal, before
         * anything expensive runs. Opt-in, and deliberately never applied to an
         * explicit search tool call.
         */
        skipTrivialQueries?: boolean
        /**
         * A model-written restatement of `query` as an explicit question about
         * the user's stored context. EMBEDDED IN PLACE OF `query` for the dense
         * arm; `query` itself still drives BM25, the dependency keys and the
         * date window.
         *
         * That split is the whole reason this is a separate parameter rather
         * than the caller just sending different text. `query` does four jobs,
         * and three of them get WORSE under a rewrite: BM25 wants the user's
         * own words, the dep keys are extracted from the literal phrasing, and
         * the date parser needs "last March" intact. Only the dense arm
         * benefits, so only the dense arm sees the rewrite.
         *
         * The text/vector distinction against `queryVector` matters too. A
         * caller can only produce a usable `queryVector` if it runs our exact
         * embedding model at our exact dimensionality; almost nobody can. A
         * rewrite is plain text, so any client with any model can produce one
         * and we embed it here.
         *
         * VALIDATED SERVER-SIDE and dropped on any doubt — see
         * `normalizeRewrittenQuery`. A rewrite is model output that came
         * through somebody else's prompt, generated from untrusted user text.
         * A client having its own validator is not a reason to skip ours.
         */
        rewrittenQuery?: string
        /**
         * Include archived rows. For ADMIN surfaces only — restoring from the
         * archive requires being able to see it. Retrieval never sets this.
         */
        includeArchived?: boolean
    }): Promise<MemorySearchResult[]> {
        const { projectId, platformId, query, chatbotId, locationId, chatIdentityId, scope, asOf, offset = 0, actor = 'system', brainId, queryVector, depFilters, speaker, sessionKey, audience } = params

        // ── TRIVIAL-QUERY GATE ──────────────────────────────────────────
        //
        // First statement in the function, before the settings read and well
        // before the query embedding, because the whole point is to skip the
        // expensive part. On the customer path the query embedding plus the
        // cross-encoder are the overwhelming majority of search latency — the
        // reranker alone is ~86.5% of p50 — and pre-turn recall blocks the
        // model's first token while they run.
        //
        // A `queryVector` caller is exempt: it has already paid for an
        // embedding elsewhere, and it is by construction not a bare "ok".
        if ((params.skipTrivialQueries ?? false) && queryVector === undefined
            && isTrivialPrompt(query)) {
            return []
        }

        const statusFilter = params.status ?? MemoryStatus.CONFIRMED
        // Precedence: explicit per-call value > the project's saved retrieval
        // defaults (Tuning page) > the built-in default. Settings reads are
        // memoized, so this stays off the hot path.
        const tuned = projectId !== null ? await memorySettingsService.get(projectId) : {}
        // Page size: caller's value > the project's configured default > 50.
        //
        // 50 is the product default and the setting the published benchmark
        // numbers are measured at. It used to be 30 here and 30 again hard-coded
        // in the MCP tool, so the documented default and the delivered default
        // disagreed and no caller could change either.
        //
        // Clamped to the project's ceiling rather than a constant, because the
        // right page size belongs to the caller: a small-context model wants
        // fewer, a multi-hop agent over a large brain wants more, and every
        // returned memory is tokens they pay for on every turn.
        const limit = Math.max(1, Math.min(
            params.limit ?? tuned.retrieval?.defaultLimit ?? DEFAULT_SEARCH_LIMIT,
            tuned.retrieval?.maxLimit ?? MAX_SEARCH_LIMIT,
        ))
        // Everything up to the end of the requested page has to be retrieved
        // and ranked before we can know which rows fall on it. Must come AFTER
        // `limit` is resolved against the project settings.
        const window = limit + offset
        const useHybrid = (params.useHybrid ?? tuned.retrieval?.useHybrid ?? true) && isPostgresLikeDb()
        const alpha = params.hybridAlpha ?? tuned.retrieval?.hybridAlpha ?? adaptiveAlphaForScope(scope)
        // Cross-encoder rerank gate (issue #191). SAFE default: only when the
        // global env is on AND a reranker URL is configured (isRerankConfigured);
        // where nothing is deployed this stays off and behavior is unchanged. A
        // project may opt OUT via retrieval.rerank=false, but can't force it on
        // when unconfigured. Runs on the hybrid path only — the gRPC keyword
        // path below returns before this is used.
        const rerankEnabled = isRerankConfigured() && (tuned.retrieval?.rerank ?? true)
        // Per-project override like `rerank`, defaulting OFF: this is new and
        // measured on one corpus, so it opts in rather than changing every
        // project's ranking on deploy.
        // Per-project override, env default, 'blend' as the safe fallback so
        // this ships inert until a project opts in.
        const fusionMode: 'blend' | 'rrf' =
            (tuned.retrieval?.fusion
                ?? (process.env.AP_MEMORY_FUSION === 'rrf' ? 'rrf' : 'blend'))
        // KG FETCH arm. Default OFF: it adds candidates, and a retrieval path
        // that widens the pool must be opted into, not inherited.
        const kgFetchEnabled = process.env.AP_MEMORY_KG_FETCH === 'true'
            && (tuned.retrieval?.kgFetch ?? true)
        const depBoostEnabled = isDepParseConfigured() && (tuned.retrieval?.depBoost ?? false)
        const useIdf = tuned.retrieval?.depUseIdf ?? true

        // gRPC search cutover. When the caller opts out of hybrid scoring
        // (useHybrid=false), route the lookup through the Rust memory-retrieve
        // service.
        //
        // THIS COMMENT USED TO SAY the engine's Search RPC was "text-substring +
        // scope/status filters today" and that semantic ranking had to fall back
        // here "until the engine adds a SemanticSearch RPC". That was true when
        // written and is not true now: Search runs query embedding, eight
        // retrieval arms fused by RRF, an executive router, and a bge cross-
        // encoder rerank. There is no SemanticSearch RPC because Search IS the
        // semantic path.
        //
        // The stale wording had a real cost. It made turning this on look like a
        // downgrade to substring matching, so nobody did — and the engine's arms,
        // router and retrieval modes served no query for as long as it stood,
        // while MEMORY_GRPC_ENABLED had been true in both QA and prod configmaps
        // the whole time. The only thing holding the path shut was `useHybrid`
        // defaulting to true and a comment that discouraged changing it.
        //
        // Verified against the engine's Search handler and by querying it
        // directly: for "how many weeks between Maria adopting Coco and Shadow",
        // it returns both gold turns at ranks 1 and 2 with real scores.
        //
        // NOTE the adapter below discards those scores (`similarity: 0`). Order
        // survives, so ranking is preserved, but callers that sort by similarity
        // will scramble the result — and the reranker-health checks in the eval
        // harness read score distributions, so they go blind on this path.
        if (grpcWritesEnabled() && !useHybrid) {
            const res = await memoryClient.search(
                {
                    textMatch: query,
                    platformId,
                    projectId: projectId ?? undefined,
                    userId: chatIdentityId,
                    agentId: chatbotId,
                    scope: scope ? scopeToProto(scope) : undefined,
                    status: statusToProto(statusFilter),
                    // Keyword-only path: no post-hoc re-ranking, so the engine
                    // can page natively rather than us over-fetching and slicing.
                    limit,
                    offset: offset > 0 ? offset : undefined,
                    excludeCategories: [],
                },
                { platformId, projectId: projectId ?? undefined, userId: chatIdentityId },
            )
            // Re-fetch from TypeORM by id so callers get the full
            // ClawdbotMemoryItem shape (proto MemoryItem doesn't carry
            // impact, confirmed*, negativeRatingCount, etc.).
            const ids = res.items.map((i) => i.id)
            if (ids.length === 0) return []
            // Brain isolation on the keyword path: the engine is brainId-unaware,
            // so re-narrow here. `brainId` in the filter matches that brain only
            // (excludes untagged rows) — the same strict semantics as the SQL path.
            const rows = await memoryRepo().findBy(brainId ? { id: In(ids), brainId } : { id: In(ids) })
            const byId = new Map(rows.map((r) => [r.id, r]))
            return ids
                .map((id) => byId.get(id))
                .filter((r) => r != null)
                .map((r) => ({ ...r, similarity: 0 } as unknown as MemorySearchResult))
        }

        // Per-stage latency instrumentation (issue: speed). Additive only —
        // measures embed / kNN / BM25 / rerank so the customer search hot path
        // is no longer a black box. One debug line per search; a warn over a
        // threshold surfaces slow searches in prod without debug logging on.
        const tPipe0 = Date.now()
        // A supplied vector skips the embed round trip entirely — the caller has
        // already paid for it. Validated rather than trusted: a wrong-length or
        // non-finite vector makes pgvector reject the whole query, which would
        // turn a caller's mistake into a 500 on the search hot path. Fall back
        // to embedding the text instead, so a bad vector degrades to today's
        // behaviour rather than to an outage.
        const suppliedVector = isUsableQueryVector(queryVector) ? queryVector as number[] : null
        if (queryVector != null && suppliedVector == null) {
            log.warn({ len: queryVector.length, want: MEMORY_EMBEDDING_DIM },
                'ignoring unusable queryVector — embedding the query text instead')
        }
        // A validated rewrite is embedded in place of the raw query text — and
        // ONLY that. Everything downstream (BM25, dep keys, date window) reads
        // `query`, which is untouched.
        //
        // An explicit `queryVector` still wins: that caller has already done
        // the equivalent work and paid for it.
        const acceptedRewrite = suppliedVector === null
            ? normalizeRewrittenQuery(params.rewrittenQuery)
            : null
        if (params.rewrittenQuery !== undefined && params.rewrittenQuery !== ''
            && acceptedRewrite === null && suppliedVector === null) {
            // Rejections are expected on a real share of turns, so this is
            // debug rather than warn — but it must be visible, because a
            // rewriter whose output is silently always discarded looks exactly
            // like a rewriter that is working.
            log.debug({ len: params.rewrittenQuery.length },
                'rewritten query rejected by validator — embedding the original text')
        }
        const textToEmbed = acceptedRewrite ?? query
        const queryEmbedding = suppliedVector ?? await generateEmbeddingForText(platformId, textToEmbed, log)
        const embedMs = Date.now() - tPipe0
        if (!queryEmbedding) {
            return fallbackTextSearch({ projectId, platformId, query, chatbotId, locationId, scope, asOf, statusFilter, limit, offset, log, actor, brainId })
        }
        let knnMs = 0
        let bm25Ms = 0
        let depBoostMs = 0
        // How many CANDIDATES the KG actually touched, and how many keys the
        // query produced. `depBoosted` only says the stage ran; these say
        // whether it found anything — a boost that fires on 0 candidates is
        // indistinguishable from one that is switched off, and that ambiguity
        // has already cost a night of invalid measurements here.
        let depBoostHits = 0
        let depBoostKeys = 0
        // KG FETCH arm: candidates the KG found that dense never returned.
        let kgFetched = 0
        let kgFetchMs = 0
        let rerankMs = 0
        // Kept alive past the rerank so rank-space fusion can still see it.
        // In 'blend' mode the boost is consumed immediately (added to
        // similarity) and this stays null.
        let kgBoost: Map<string, number> | null = null
        let rrfApplied = 0
        // Slow-search warn threshold (ms) — env-tunable so ops can dial it
        // without a deploy. Default 800ms ≈ a cold embed round-trip + rerank.
        const SEARCH_SLOW_MS = Number(process.env.MEMORY_SEARCH_SLOW_MS ?? 800)

        // Resolve the location chain up front so the SQL can filter
        // LOCATION-scoped memories to only those at the queried location
        // or any ancestor (current location + parents up to project root).
        const locationChain = locationId ? await getLocationChain(locationId) : null

        const embeddingStr = `[${queryEmbedding.join(',')}]`
        const ds = databaseConnection()

        // Status filter: when asOf is set we expand to also include
        // SUPERSEDED memories — they were CONFIRMED at the queried
        // point in time, the bi-temporal `validTo > asOf` clause
        // (added below) handles whether they were valid then.
        // Without that, time-travel returns empty even though the
        // memory exists in history.
        // Status predicate, parameterised BY INDEX rather than by a literal `$3`.
        //
        // This was the string '"status" = $3', which is correct only for the
        // main query, whose parameters are [embedding, platformId, status].
        // Every additive arm reused that same string against its OWN parameter
        // list, where $3 is something else entirely — a brainId, a projectId.
        //
        // The failure is silent in the case that matters. A brain-scoped search
        // builds [ids, projectId, brainId], so `"status" = $3` compares status
        // against 'locomo_6_66764ce2', matches nothing, and the arm returns zero
        // rows with no error. When the counts do not line up it throws instead,
        // and every arm catches and logs "skipped" because they are all
        // deliberately fail-soft.
        //
        // Measured consequence, from the search timing log: dateWindowFetched,
        // temporalVariantFetched and kgFactFetched were 0 on EVERY request while
        // their flags read enabled. Arms that looked like they were doing
        // nothing useful were in fact fetching nothing at all, which reframes
        // every "this arm measured ~0" result taken on this path.
        const statusNeedsParam = !(asOf && params.status == null)
        // ARCHIVED ROWS ARE INVISIBLE TO EVERY ARM.
        //
        // Bundled into the status clause rather than added per-arm on purpose.
        // There are seven queries that build candidates, and the last time a
        // predicate was maintained per-arm — `statusClause` hard-coded as `$3`
        // — every additive arm silently fetched zero rows and invalidated a run
        // of A/B results before anyone noticed. A filter that must hold
        // everywhere gets defined once.
        //
        // `includeArchived` exists for the admin surfaces that have to be able
        // to SEE the archive in order to restore from it. Retrieval never sets
        // it.
        const archivedClause = (params.includeArchived ?? false)
            ? ''
            : ' AND "archivedAt" IS NULL'
        const statusSql = (i: number): string => (statusNeedsParam
            ? `"status" = $${i}`
            : '("status" = \'confirmed\' OR "status" = \'superseded\')') + archivedClause
        const statusClause = statusSql(3)
        const sqlParams: unknown[] = (asOf && params.status == null)
            ? [embeddingStr, platformId]
            : [embeddingStr, platformId, statusFilter]
        let paramIdx = sqlParams.length + 1

        let sql = `
            SELECT
                ${CANDIDATE_COLUMNS_DATED},
                1 - ("embedding" <=> $1::vector) AS similarity
            FROM "clawdbot_memory_item"
            WHERE "platformId" = $2
              AND ${statusClause}
              AND "embedding" IS NOT NULL
              AND 1 - ("embedding" <=> $1::vector) >= 0.3
        `

        // Every scope/tenancy predicate is recorded as it is added, so the KG
        // fetch arm below is generated from the SAME list rather than a
        // hand-copied duplicate. `brainId` in particular is a hard isolation
        // boundary — a second retrieval path that silently forgot it would let
        // a brain consumer read the owner's workspace.
        const scopeFilters: Array<{ clause: (i: number) => string, param: unknown }> = []

        // Scope filtering: include platform-level + project-level + agent/user if specified
        if (scope) {
            scopeFilters.push({ clause: (i) => ` AND "scope" = $${i}`, param: scope })
        }
        else if (projectId) {
            // Include platform memories + project memories + agent/user memories for this project
            scopeFilters.push({ clause: (i) => ` AND ("projectId" IS NULL OR "projectId" = $${i})`, param: projectId })
        }

        // Brain isolation (strict): restrict to this brain's rows only. Uses
        // `= $n` (not `IS NULL OR ...`) on purpose — it MUST exclude untagged
        // working memory so a brain consumer cannot read the owner's workspace.
        // Dependency-key filters, pushed into scopeFilters so EVERY path
        // inherits them — the dense query and each additive arm replays this
        // list, so a filter added here cannot be silently skipped by one of
        // them. `&&` is array overlap: true when the memory carries any of the
        // requested keys.
        for (const [col, vals] of [
            ['depSp', depFilters?.subjectVerb],
            ['depPo', depFilters?.verbObject],
            ['depPredicates', depFilters?.predicate],
            ['depNouns', depFilters?.noun],
        ] as Array<[string, string[] | undefined]>) {
            if (vals != null && vals.length > 0) {
                const lowered = vals.map((v) => v.toLowerCase())
                scopeFilters.push({
                    clause: (i) => ` AND "${col}" && $${i}::text[]`,
                    param: lowered,
                })
            }
        }
        // Speaker and session, in the SAME list, for the same reason: every
        // additive arm replays scopeFilters, so a filter placed here cannot be
        // skipped by one of them. Both columns are scalar, so this is `= ANY`
        // rather than the array-overlap `&&` used for the dep keys above.
        for (const [col, vals] of [
            ['speaker', speaker],
            ['sessionKey', sessionKey],
        ] as Array<[string, string[] | undefined]>) {
            if (vals != null && vals.length > 0) {
                scopeFilters.push({
                    clause: (i) => ` AND "${col}" = ANY($${i}::text[])`,
                    param: vals,
                })
            }
        }
        if (brainId) {
            scopeFilters.push({ clause: (i) => ` AND "brainId" = $${i}`, param: brainId })
        }

        // Row-level read access, in the SAME list and for the same reason as
        // everything above it: an access predicate has to hold on every
        // additive arm or it holds on none, and a post-filter after the arms
        // merge leaks through whichever arm forgot.
        //
        // Omitting `audience` entirely is NOT "no restriction" — it is the
        // caller declining to say who they are, so they get unrestricted rows
        // only. That is why the default is an empty holdings array rather than
        // a skipped filter.
        scopeFilters.push(audienceFilter(audience ?? []))

        /**
         * Append the status predicate and every scope filter to an additive
         * arm's query, numbering parameters from the END of the array it is
         * handed and pushing the values as it goes.
         *
         * Every arm used to inline this, and each one re-derived its own
         * starting index — which is where the `"status" = $3` bug lived and hid.
         * Numbering here, once, off the array itself, makes the class of bug
         * unrepresentable: the index and the push cannot drift apart because
         * they happen on the same line.
         */
        const appendScopeAndStatus = (sql: string, p: unknown[]): string => {
            let i = p.length + 1
            // Routed through `statusSql` rather than re-deriving the predicate.
            // This helper used to carry its own copy of the status logic, which
            // is one more place for it to drift from the dense arm — the exact
            // failure this helper was introduced to prevent.
            sql += ` AND ${statusSql(i)}`
            if (statusNeedsParam) {
                p.push(statusFilter)
                i++
            }
            for (const f of scopeFilters) {
                sql += f.clause(i)
                p.push(f.param)
                i++
            }
            return sql
        }

        if (chatbotId) {
            scopeFilters.push({ clause: (i) => ` AND ("chatbotId" IS NULL OR "chatbotId" = $${i})`, param: chatbotId })
        }

        if (chatIdentityId) {
            scopeFilters.push({ clause: (i) => ` AND ("chatIdentityId" IS NULL OR "chatIdentityId" = $${i})`, param: chatIdentityId })
        }

        // Location chain filter: LOCATION-scoped memories must match the chain;
        // other scopes (platform/project/agent/user/session) pass through. This
        // is gated on locationId being given — without it, no location filtering
        // happens and behavior matches pre-Location-scope callers.
        if (locationChain) {
            scopeFilters.push({ clause: (i) => ` AND ("scope" != 'location' OR "locationId" = ANY($${i}::text[]))`, param: locationChain })
        }

        // Bi-temporal as-of filter: a memory was "knowable as true at T"
        // when learnedAt <= T (agent had recorded it) AND validFrom <= T
        // AND (validTo IS NULL OR validTo > T) (still valid at that time).
        // Without asOf, we behave as before (currently-valid only is implied
        // by status='confirmed' for most callers).
        if (asOf) {
            scopeFilters.push({ clause: (i) => ` AND "learnedAt" <= $${i}::timestamptz`, param: asOf })
            scopeFilters.push({ clause: (i) => ` AND "validFrom" <= $${i}::timestamptz`, param: asOf })
            scopeFilters.push({ clause: (i) => ` AND ("validTo" IS NULL OR "validTo" > $${i}::timestamptz)`, param: asOf })
        }

        for (const f of scopeFilters) {
            sql += f.clause(paramIdx)
            sqlParams.push(f.param)
            paramIdx++
        }

        // Over-fetch by similarity, then re-sort by the unified score
        // (recency × importance × similarity, scope-weighted). Keeps the
        // SQL simple while letting the scorer pick the actually-relevant
        // results from a wider candidate pool.
        // When reranking, widen the candidate pool so the cross-encoder has a
        // real set to rescore (a right answer sitting at hybrid-rank 15 can't be
        // lifted to #1 if it was never fetched). Bounded by the reranker's
        // top-N cap so latency stays predictable.
        const rerankPoolTarget = rerankEnabled ? Math.min(Math.max(limit * 4, 20), rerankTopN()) : 0
        const overfetchLimit = Math.max(window * SCORE_OVERFETCH_MULTIPLIER, rerankPoolTarget)
        sql += ` ORDER BY "embedding" <=> $1::vector LIMIT $${paramIdx}`
        sqlParams.push(overfetchLimit)

        const tKnn0 = Date.now()
        const candidatesRaw = await ds.query(sql, sqlParams) as Array<{
            id: string
            chatbotId: string | null
            locationId: string | null
            type: string
            content: string
            category: string | null
            importance: number
            source: string | null
            chatIdentityId: string | null
            scope: MemoryScope
            status: MemoryStatus
            confidence: number
            similarity: number
            learnedAt: string | null
            validFrom: string | null
            validTo: string | null
            lastAccessedAt: string | null
            accessCount: number | null
            positiveRatingCount: number | null
            negativeRatingCount: number | null
            metadata: unknown
        }>
        knnMs = Date.now() - tKnn0
        // Derive subjectContactId from metadata.contactId so the
        // frontend can deep-link results to the contact-detail page.
        // Drop the raw metadata blob before returning — it's not part
        // of the MemorySearchResult contract.
        // Shared by the dense arm and the KG fetch arm so both produce
        // identically-shaped candidates.
        const toCandidate = (c: (typeof candidatesRaw)[number]) => {
            const meta = c.metadata as { contactId?: unknown } | null | undefined
            const subjectContactId = meta && typeof meta === 'object' && typeof meta.contactId === 'string'
                ? meta.contactId
                : null
            const { metadata: _drop, ...rest } = c
            void _drop
            return { ...rest, subjectContactId }
        }
        const candidates = candidatesRaw.map(toCandidate)

        // ── DATE-WINDOW ARM ──────────────────────────────────────────────────
        //
        // When the QUESTION pins a time, guarantee memories from that time are
        // in the pool. Today they usually are not: on time-pinned failures an
        // exact-date memory was retrieved for only 3 of 15 questions, and 2 had
        // nothing within a week. Retrieval is chosen by similarity alone, so
        // "on March 16, 2022" contributes nothing and the model then reasons
        // correctly over the wrong window — right subject, wrong period.
        //
        // Measured scope: 16% of LOCOMO failures carry an absolute date the
        // local parser already resolves, plus a further slice of the "answer was
        // in context but wrong" bucket that turned out to be time-binding rather
        // than ambiguous gold.
        //
        // ADDITIVE, deliberately. Filtering to the window is the obvious move
        // and the one we already paid for: the subject-enumeration arm displaced
        // real memories with synthetic content on ~99% of questions and cost
        // ~19 points on LongMemEval. This only ADDS candidates the reranker can
        // then judge, so a wrong window costs a few rows rather than the answer.
        //
        // Ordered by distance from the window midpoint, not by similarity — the
        // whole point is to reach rows similarity did NOT surface.
        let dateWindowFetched = 0
        let temporalVariantFetched = 0
        let temporalVariantMs = 0
        let dateWindow: { start: Date, end: Date } | null = null
        // Memories whose GRAPH EDGE carries an event date inside the window,
        // even though the memory's own validFrom does not. See the fact-date arm
        // below for why the two differ.
        const eventDateInWindow = new Set<string>()
        let factDateFetched = 0
        let dateWindowBoosted = 0
        let dateWindowMs = 0
        if (isTemporalParseEnabled() && candidates.length > 0) {
            const tDw0 = Date.now()
            try {
                // Anchor relative phrases to the CALLER'S time, not the
                // server clock. "last month" asked of a 2023 conversation must
                // resolve to 2023 — anchoring to now() would put every relative
                // window three years in the future and retrieve nothing.
                // `asOf` already carries exactly this ("as of this time"), so
                // reuse it rather than inventing a second field.
                const win = await parseTimeWindow(
                    query, log, asOf ? new Date(asOf) : undefined,
                )
                dateWindow = win ? { start: win.start, end: win.end } : null
                if (win) {
                    const slack = dateWindowSlackDays() * 86_400_000
                    const from = new Date(win.start.getTime() - slack)
                    const to = new Date(win.end.getTime() + slack)
                    const have = new Set(candidates.map((c) => c.id))
                    const dwParams: unknown[] = [from, to]
                    let dwIdx: number
                    let dwSql = `
                        SELECT ${CANDIDATE_COLUMNS_DATED},
                               0::float8 AS similarity
                          FROM "clawdbot_memory_item"
                         WHERE "validFrom" >= $1 AND "validFrom" < $2
                           `
                    // SAME scope/tenancy predicates as the dense query, replayed
                    // from the recorded list. A second path to memory rows must
                    // never be able to drift from brain isolation.
                    dwSql = appendScopeAndStatus(dwSql, dwParams)
                    dwIdx = dwParams.length + 1
                    dwSql += ` ORDER BY abs(EXTRACT(EPOCH FROM ("validFrom" - $${dwIdx}::timestamptz)))`
                        + ` LIMIT $${dwIdx + 1}`
                    dwParams.push(new Date((win.start.getTime() + win.end.getTime()) / 2))
                    dwParams.push(dateWindowTopN())
                    const dwRows = await ds.query(dwSql, dwParams) as typeof candidatesRaw
                    for (const r of dwRows) {
                        if (have.has(r.id)) continue
                        candidates.push(toCandidate(r))
                        have.add(r.id)
                        dateWindowFetched++
                    }

                    // ── FACT-DATE ARM ───────────────────────────────────────
                    //
                    // The window above filters on the MEMORY's validFrom, which
                    // is the date of the session the turn was said in. The graph
                    // holds a different and better date: the event date the
                    // extractor RESOLVED, written on the edge.
                    //
                    // They routinely disagree, and the disagreement is the whole
                    // point of extracting dates at all:
                    //
                    //   turn  "I've been playing for a month now"   session 2022-03
                    //   edge  John --has_been_playing_for--> drums  event   2022-02
                    //
                    // A question about February finds nothing by session date;
                    // the memory that answers it is filed under March. Every
                    // date-pinned question of that shape was unreachable, and no
                    // amount of embedding tuning reaches it, because the date
                    // simply is not in the text.
                    //
                    // Restricted to edges carrying an explicit eventDate:
                    // createEdge defaults validFrom to now(), so without that
                    // guard this would match every undated edge in the corpus
                    // against any window containing today.
                    try {
                        const fdIds = await ds.query(
                            `SELECT DISTINCT e."sourceMemoryId" AS id
                               FROM "memory_edge" e
                              WHERE e."validFrom" >= $1 AND e."validFrom" < $2
                                AND e."metadata" ? 'eventDate'
                                AND e."sourceMemoryId" IS NOT NULL
                                AND (e."validTo" IS NULL OR e."validTo" > now())
                              LIMIT $3`,
                            [from, to, dateWindowTopN()],
                        ) as Array<{ id: string }>
                        const fdMissing = fdIds.map((r) => r.id)
                        if (fdMissing.length > 0) {
                            // Tenancy comes from the MEMORY, replayed from the
                            // same recorded scope predicates as the dense query:
                            // edges carry NULL brainId, so scoping this by the
                            // edge would leak across brains.
                            const fdParams: unknown[] = [fdMissing]
                            let fdSql = `
                                SELECT ${CANDIDATE_COLUMNS_DATED},
                                       0::float8 AS similarity
                                  FROM "clawdbot_memory_item"
                                 WHERE "id" = ANY($1::text[])
                                   `
                            fdSql = appendScopeAndStatus(fdSql, fdParams)
                            const fdRows = await ds.query(fdSql, fdParams) as typeof candidatesRaw
                            for (const r of fdRows) {
                                // Mark it in-window whether or not it is new, so
                                // the page-share narrowing below can reserve a
                                // slot for it. A memory already fetched densely
                                // still needs to count as in-window.
                                eventDateInWindow.add(r.id)
                                if (have.has(r.id)) continue
                                candidates.push(toCandidate(r))
                                have.add(r.id)
                                factDateFetched++
                            }
                        }
                    }
                    catch (err) {
                        // Additive and fail-soft, like every other fetch arm.
                        log.warn({ err }, 'fact-date arm skipped')
                    }

                    // ── TEMPORAL VARIANT ARM ────────────────────────────────
                    //
                    // Match against the DATE-RESOLVED form of each memory,
                    // which lives in the secondary index rather than in the
                    // memory's own text.
                    //
                    // Inside `if (win)` on purpose: this only fires when the
                    // QUERY carries a time expression. The first version of
                    // this idea rewrote memory content instead, so every
                    // memory's vector shifted for every query — measured at
                    // +42 across temporal / multi-hop / open-domain and -50 on
                    // single-hop, which asks about time never. Gating on the
                    // query removes that collateral by construction.
                    //
                    // Appends only. Never reorders. At 88.8% accuracy about
                    // five times more affected questions are already CORRECT
                    // than wrong, so an arm that perturbs existing ranking
                    // loses more than it gains — that is how HyDE produced a
                    // p=6e-13 retrieval win with negative expected accuracy.
                    if (temporalVariantEnabled()) {
                        const tv0 = Date.now()
                        try {
                            const tvRows = await ds.query(
                                `SELECT DISTINCT ON ("memoryId") "memoryId"
                                   FROM "memory_query_index"
                                  WHERE "platformId" = $2
                                    AND "generator" = $3
                                    AND ($4::text IS NULL OR "projectId" = $4)
                                    AND ($5::text IS NULL OR "brainId" = $5)
                                    AND "embedding" IS NOT NULL
                                  ORDER BY "memoryId", "embedding" <=> $1::vector
                                  LIMIT $6`,
                                [embeddingStr, platformId, TEMPORAL_GENERATOR,
                                    projectId, brainId ?? null, temporalVariantTopN()],
                            ) as Array<{ memoryId: string }>
                            const missing = tvRows.map((r) => r.memoryId).filter((id) => !have.has(id))
                            if (missing.length > 0) {
                                const tvParams: unknown[] = [missing]
                                let tvSql = `
                                    SELECT ${CANDIDATE_COLUMNS_DATED},
                                           0::float8 AS similarity
                                      FROM "clawdbot_memory_item"
                                     WHERE "id" = ANY($1::text[])
                                       `
                                // Same scope predicates as the dense query: a
                                // second path to memory rows must not be able
                                // to drift from brain isolation.
                                tvSql = appendScopeAndStatus(tvSql, tvParams)
                                const tvItems = await ds.query(tvSql, tvParams) as typeof candidatesRaw
                                for (const r of tvItems) {
                                    if (have.has(r.id)) continue
                                    candidates.push(toCandidate(r))
                                    have.add(r.id)
                                    temporalVariantFetched++
                                }
                            }
                        }
                        catch (err) {
                            // Additive and fail-soft: without it the page is
                            // exactly what it is today.
                            log.warn({ err }, 'temporal variant arm skipped')
                        }
                        temporalVariantMs = Date.now() - tv0
                    }

                    // FETCHING IS NOT THE PROBLEM — RANKING IS.
                    //
                    // Measured on the clean baseline over 15 time-pinned
                    // failures: 11 (73%) ALREADY had an in-window memory in the
                    // returned 50, at ranks 18/25/41, 26/48, 17/42, 22,
                    // 14/28/38. Only 4 were genuinely absent. The model reads a
                    // 50-item list and answers from the top, so a right-period
                    // memory at rank 22 loses to a wrong-period one at rank 2.
                    //
                    // The first version of this arm only ADDED rows and measured
                    // dateWindowFetched=0 on every time-pinned question — a
                    // no-op, because the rows were already in the 200-candidate
                    // pool.
                    //
                    // So nudge in-window candidates up instead. Deliberately a
                    // SMALL additive bump on similarity, not a re-sort: promoting
                    // a structural signal over dense ranking is exactly what RRF
                    // + a widened KG fetch did, and that cost -2.42 on LOCOMO and
                    // -6.57 on LongMemEval. The reranker still governs; this only
                    // breaks ties in favour of the period the question asked for.
                    const lo = from.getTime()
                    const hi = to.getTime()
                    const bump = dateWindowBoost()
                    for (const c of candidates) {
                        const vf = c.validFrom ? Date.parse(String(c.validFrom)) : NaN
                        if (!Number.isFinite(vf) || vf < lo || vf >= hi) continue
                        c.similarity = Math.min(1, c.similarity + bump)
                        dateWindowBoosted++
                    }
                    log.debug({
                        window: `${win.start.toISOString().slice(0, 10)}..${win.end.toISOString().slice(0, 10)}`,
                        via: win.source, text: win.text, added: dateWindowFetched,
                    }, 'date-window arm')
                }
            }
            catch (err) {
                // Never fail a search because a date could not be parsed.
                log.warn({ err }, 'date-window arm skipped')
            }
            dateWindowMs = Date.now() - tDw0
        }

        // Hybrid retrieval (Phase A): blend pgvector cosine with BM25-style
        // `ts_rank_cd` over the generated `contentTsv` column. Blend weight
        // is scope-adaptive — see `adaptiveAlphaForScope`. We only compute
        // BM25 for the existing candidate set (over-fetched by SCORE_OVERFETCH_MULTIPLIER
        // for similarity) — BM25-only hits with no vector match are out of
        // scope for v1; the over-fetch usually surfaces them anyway.
        //
        // PATENT NOTE: the scope-adaptive blend weight is the patent-
        // continuation surface tied to the hierarchical-memory claim.
        if (useHybrid && candidates.length > 0) {
            const tBm0 = Date.now()
            const ids = candidates.map((c) => c.id)
            const bm25Rows = await ds.query(
                `SELECT "id",
                        ts_rank_cd("contentTsv", websearch_to_tsquery('english', $1)) AS bm25_raw
                 FROM "clawdbot_memory_item"
                 WHERE "id" = ANY($2::text[])
                   AND "contentTsv" @@ websearch_to_tsquery('english', $1)`,
                [query, ids],
            ) as Array<{ id: string, bm25_raw: number }>
            // Normalize BM25 against the candidate set max so the blend is bounded.
            const maxBm25 = bm25Rows.reduce((m, r) => Math.max(m, r.bm25_raw), 0)
            const bm25Norm = new Map<string, number>()
            if (maxBm25 > 0) {
                for (const r of bm25Rows) bm25Norm.set(r.id, r.bm25_raw / maxBm25)
            }
            for (const c of candidates) {
                const kw = bm25Norm.get(c.id) ?? 0
                c.similarity = alpha * c.similarity + (1 - alpha) * kw
            }
            bm25Ms = Date.now() - tBm0
        }

        // Dependency-key boost. Runs AFTER the hybrid blend and BEFORE the
        // rerank pool is chosen, deliberately: the pool is sliced by
        // `similarity`, so improving the ordering here is what lets the
        // cross-encoder see a better 40 candidates instead of a worse 150.
        //
        // Measured as a boost on the same 1,961 questions, paired McNemar
        // against pure dense: all@1 +69 (p=1.2e-09), all@5 +57 (p=3.5e-11),
        // all@10 +42 (p=1.6e-08). Gains concentrate where a specific fact has
        // to be found — single_hop +19, adversarial +16, temporal +9 at
        // all@10 — and are flat on multi_hop and open_domain.
        //
        // Weights are the measured selectivity of each key class, NOT guesses:
        // a predicate+object key selects a median of 1 memory, subject+predicate
        // 1, and a bare predicate 2 (against 142 for the nine-label KG this
        // replaces). Object matches are therefore the strongest evidence.
        //
        // Fail-soft: an unparseable query or a sidecar outage leaves
        // `similarity` untouched and search keeps its hybrid ordering.
        // Hoisted so the subject-enumeration arm can reuse the SAME parse rather
        // than calling the sidecar twice for one search.
        let depQueryPredicates: string[] = []
        if (depBoostEnabled && candidates.length > 0) {
            const tDep0 = Date.now()
            try {
                const keys = await parseDepKeys(query, log)
                depQueryPredicates = keys?.predicates ?? []
                // ── KG FETCH ARM ────────────────────────────────────────────
                //
                // Until now the KG could only ever RE-SCORE what dense already
                // returned — the boost query below is scoped
                // `WHERE id = ANY(<dense candidates>)`. Measured consequence:
                // 70.4% of failures have gold missing (or partly missing) from a
                // 150-deep dense pool, and only 18.1% are fixable by ranking.
                // Of the gold dense never fetches, 80.8% shares a SELECTIVE key
                // with the query — the graph could reach it all along.
                //
                // Selectivity is mandatory, not a tuning knob: a key present on
                // 500 memories fetches 500 memories, which is how every earlier
                // naive KG-filter attempt died. Only keys with IDF >= the floor
                // are allowed to retrieve.
                //
                // Simulated at topN=30: +17.2 candidates per query (on a ~120
                // pool) putting gold into 158 questions that currently have none.
                if (kgFetchEnabled && keys != null && projectId !== null) {
                    const tKg0 = Date.now()
                    try {
                        const allKeys = [...keys.po, ...keys.sp, ...keys.predicates, ...keys.nouns]
                        if (allKeys.length > 0) {
                            const statRows = await ds.query(
                                `SELECT "key", "df",
                                        (SELECT COUNT(*) FROM "clawdbot_memory_item"
                                         WHERE "projectId" = $2) AS corpus
                                 FROM "memory_dep_key_stats"
                                 WHERE "projectId" = $2 AND "key" = ANY($1::text[])`,
                                [allKeys, projectId],
                            ) as Array<{ key: string, df: number, corpus: number }>
                            const corpus = Math.max(1, Number(statRows[0]?.corpus ?? 1))
                            const sel = statRows
                                .map((r) => ({ k: r.key, idf: Math.log(corpus / Math.max(1, Number(r.df))) }))
                                .filter((r) => r.idf >= kgFetchMinIdf())
                            if (sel.length > 0) {
                                const have = new Set(candidates.map((c) => c.id))
                                const kgParams: unknown[] = (asOf && params.status == null)
                                    ? [embeddingStr, platformId]
                                    : [embeddingStr, platformId, statusFilter]
                                let kgIdx = kgParams.length + 1
                                const keyIdx = kgIdx
                                kgParams.push(sel.map((r) => r.k)); kgIdx++
                                const wIdx = kgIdx
                                kgParams.push(sel.map((r) => r.idf)); kgIdx++
                                let kgSql = `
                                    SELECT
                                        ${CANDIDATE_COLUMNS},
                                        1 - ("embedding" <=> $1::vector) AS similarity,
                                        COALESCE((SELECT SUM(s.w)
                                                  FROM unnest($${keyIdx}::text[], $${wIdx}::float8[]) AS s(k, w)
                                                  WHERE s.k = ANY("depPo") OR s.k = ANY("depSp")
                                                     OR s.k = ANY("depPredicates") OR s.k = ANY("depNouns")), 0) AS kg_score
                                    FROM "clawdbot_memory_item"
                                    WHERE "platformId" = $2
                                      AND ${statusClause}
                                      AND "embedding" IS NOT NULL
                                      AND ("depPo" && $${keyIdx}::text[] OR "depSp" && $${keyIdx}::text[]
                                           OR "depPredicates" && $${keyIdx}::text[] OR "depNouns" && $${keyIdx}::text[])
                                `
                                // SAME scope/tenancy predicates as the dense
                                // query, replayed from the recorded list — this
                                // is a second path to memory rows and must not
                                // be able to drift from brain isolation.
                                for (const f of scopeFilters) {
                                    kgSql += f.clause(kgIdx)
                                    kgParams.push(f.param)
                                    kgIdx++
                                }
                                kgSql += ` ORDER BY kg_score DESC LIMIT $${kgIdx}`
                                kgParams.push(kgFetchTopN())
                                const kgRows = await ds.query(kgSql, kgParams) as typeof candidatesRaw
                                for (const r of kgRows) {
                                    if (have.has(r.id)) continue
                                    candidates.push(toCandidate(r))
                                    have.add(r.id)
                                    kgFetched++
                                }
                            }
                        }
                    }
                    catch (err) {
                        // Additive and fail-soft: without it we simply serve the
                        // dense pool exactly as before.
                        log.warn({ err }, 'KG fetch arm skipped')
                    }
                    kgFetchMs = Date.now() - tKg0
                }
                const hasKeys = keys != null
                    && (keys.sp.length + keys.po.length + keys.predicates.length) > 0
                if (hasKeys) {
                    const ids = candidates.map((c) => c.id)
                    // Scored in SQL so the GIN indexes do the work; pulling the
                    // arrays back to compute overlap in Node would read four
                    // text[] columns for every candidate on the hot path.
                    // Per-class weights are the FALLBACK, not the plan. A
                    // `predicate` match can be `share` (1,322 of 5,896
                    // memories) or `adopt` (13); one fixed number cannot be
                    // right for both. IDF weighting — log(N/df), i.e. how much
                    // the key EXCLUDES — beat these on 1,961 questions:
                    // all@3 +27 (p=0.0032), all@5 +19 (p=0.018), never worse.
                    const w = tuned.retrieval?.depKeyWeights
                    const wPo = w?.predicateObject ?? 1.0
                    const wSp = w?.subjectPredicate ?? 0.5
                    const wPr = w?.predicate ?? 0.1

                    // IDF is per-PROJECT: "rare" is a property of a corpus, and
                    // a term that is distinctive in one brain is ubiquitous in
                    // another. Missing stats fall back to the class weights
                    // rather than scoring everything zero — an un-backfilled
                    // project must degrade, not break.
                    let idf: Map<string, number> | null = null
                    if (useIdf && projectId !== null) {
                        const all = [...keys.po, ...keys.sp, ...keys.predicates]
                        if (all.length > 0) {
                            const statRows = await ds.query(
                                `SELECT "key", "df",
                                        (SELECT COUNT(*) FROM "clawdbot_memory_item"
                                         WHERE "projectId" = $2) AS corpus
                                 FROM "memory_dep_key_stats"
                                 WHERE "projectId" = $2 AND "key" = ANY($1::text[])`,
                                [all, projectId],
                            ) as Array<{ key: string, df: number, corpus: number }>
                            if (statRows.length > 0) {
                                const n = Math.max(1, Number(statRows[0].corpus))
                                idf = new Map(statRows.map((r) =>
                                    [r.key, Math.log(n / Math.max(1, Number(r.df)))]))
                            }
                        }
                    }

                    const boostRows = idf
                        ? await ds.query(
                            // Sum the IDF of every key that matched, so a
                            // memory sharing several rare keys outscores one
                            // sharing a single common key.
                            `SELECT "id",
                                    COALESCE((SELECT SUM(s.w) FROM unnest($1::text[], $2::float8[]) AS s(k, w)
                                              WHERE s.k = ANY("depPo") OR s.k = ANY("depSp")
                                                 OR s.k = ANY("depPredicates")), 0) AS kg_boost
                             FROM "clawdbot_memory_item"
                             WHERE "id" = ANY($3::text[])`,
                            [[...idf.keys()], [...idf.values()], ids],
                        ) as Array<{ id: string, kg_boost: number }>
                        : await ds.query(
                            `SELECT "id",
                                    (CASE WHEN "depPo" && $1::text[] THEN $5::float8 ELSE 0 END)
                                  + (CASE WHEN "depSp" && $2::text[] THEN $6::float8 ELSE 0 END)
                                  + (CASE WHEN "depPredicates" && $3::text[] THEN $7::float8 ELSE 0 END)
                                    AS kg_boost
                             FROM "clawdbot_memory_item"
                             WHERE "id" = ANY($4::text[])`,
                            [keys.po, keys.sp, keys.predicates, ids, wPo, wSp, wPr],
                        ) as Array<{ id: string, kg_boost: number }>
                    const boost = new Map<string, number>()
                    for (const r of boostRows) {
                        if (r.kg_boost > 0) boost.set(r.id, Number(r.kg_boost))
                    }
                    depBoostHits = boost.size
                    depBoostKeys = keys.po.length + keys.sp.length + keys.predicates.length
                    if (fusionMode === 'rrf') {
                        // Hand the raw scores to the fusion step instead of
                        // folding them into `similarity`. Doing both would let
                        // the KG vote twice — once in the score the reranker
                        // then dilutes, once in the rank it does not.
                        kgBoost = boost
                    }
                    else if (boost.size > 0) {
                        // IDF sums run ~10x the class-weight scale, so divide
                        // to keep depBoostWeight meaning the same thing in both
                        // modes — otherwise switching the toggle silently
                        // changes the strength of a knob the user already tuned.
                        const scale = idf ? 10 : 1
                        const w = (tuned.retrieval?.depBoostWeight ?? depBoostWeight()) / scale
                        for (const c of candidates) {
                            c.similarity += w * (boost.get(c.id) ?? 0)
                        }
                    }
                }
            }
            catch (err) {
                // Never fail a search for a boost that could not be computed.
                log.warn({ err }, 'dep-key boost skipped — serving hybrid ordering')
            }
            depBoostMs = Date.now() - tDep0
        }

        // ── DOC2QUERY FETCH ARM ──────────────────────────────────────────────
        //
        // A second kNN, over the QUESTIONS each memory was generated to answer,
        // mapped back to the memories themselves.
        //
        // Placed outside the dep-boost block on purpose: this has nothing to do
        // with dependency keys, and nesting it there would make it silently
        // inert whenever DEP_BOOST is off — the exact "flag looks on but the
        // code never runs" failure that cost a day of invalid measurements on
        // the KG arm.
        //
        // Why it exists: ~half of all failures are "gold never retrieved", and
        // that bucket is neither a storage nor a ranking problem. Queried with
        // its OWN text, unreachable gold is found 88 times out of 88, 73 of
        // them at rank 1. The question simply does not look like the memory:
        //
        //     Q:    "When did John resume playing drums in his adulthood?"
        //     gold: "I've been playing for a month now, it's been tough but fun."
        //
        // ADDITIVE, like the KG arm: it only ever appends candidates the dense
        // pool missed, and the ordinary ranking still decides what is shown.
        let d2qFetched = 0
        let d2qMs = 0
        if (doc2queryEnabled() && candidates.length >= 0) {
            const tD2q0 = Date.now()
            try {
                const have = new Set(candidates.map((c) => c.id))
                // Tenancy is filtered on the INDEX table directly rather than
                // resolved by joining afterwards — this is a second path to
                // memory rows and must not be able to drift from brain
                // isolation. The memory rows themselves are then re-fetched
                // through the SAME scopeFilters as the dense query, so every
                // scope rule applies twice rather than zero times.
                const idRows = await ds.query(
                    `SELECT DISTINCT ON ("memoryId") "memoryId",
                            1 - ("embedding" <=> $1::vector) AS q_sim
                       FROM "memory_query_index"
                      WHERE "platformId" = $2
                        AND ($3::text IS NULL OR "projectId" = $3)
                        AND ($4::text IS NULL OR "brainId" = $4)
                        AND "embedding" IS NOT NULL
                      ORDER BY "memoryId", "embedding" <=> $1::vector
                      LIMIT $5`,
                    [embeddingStr, platformId, projectId, brainId ?? null, doc2queryTopN()],
                ) as Array<{ memoryId: string, q_sim: number }>
                const missing = idRows.filter((r) => !have.has(r.memoryId))
                if (missing.length > 0) {
                    const d2qParams: unknown[] = (asOf && params.status == null)
                        ? [embeddingStr, platformId]
                        : [embeddingStr, platformId, statusFilter]
                    let d2qIdx = d2qParams.length + 1
                    const idIdx = d2qIdx
                    d2qParams.push(missing.map((r) => r.memoryId)); d2qIdx++
                    let d2qSql = `
                        SELECT
                            ${CANDIDATE_COLUMNS},
                            1 - ("embedding" <=> $1::vector) AS similarity
                        FROM "clawdbot_memory_item"
                        WHERE "platformId" = $2
                          AND ${statusClause}
                          AND "id" = ANY($${idIdx}::text[])
                    `
                    for (const f of scopeFilters) {
                        d2qSql += f.clause(d2qIdx)
                        d2qParams.push(f.param)
                        d2qIdx++
                    }
                    const rows = await ds.query(d2qSql, d2qParams) as typeof candidatesRaw
                    for (const r of rows) {
                        if (have.has(r.id)) continue
                        candidates.push(toCandidate(r))
                        have.add(r.id)
                        d2qFetched++
                    }
                }
            }
            catch (err) {
                // Additive and fail-soft: without it the dense pool is served
                // exactly as it is today.
                log.warn({ err }, 'doc2query fetch arm skipped')
            }
            d2qMs = Date.now() - tD2q0
        }

        // KG FACT ARM.
        //
        // Match the query against SENTENCES rendered from graph edges, then map
        // back to the memories those edges came from.
        //
        // The knowledge graph has never been reachable by meaning. An edge is a
        // triple with no text and no embedding, so the only join between a
        // question and the graph was lexical overlap on dependency keys — which
        // is why the KG fetch arm recovered gold for 4 of 400 questions while a
        // simulation predicted 80.8%. The simulation measured whether KEYS
        // overlapped; keys are words, and "car" is not "prius".
        //
        // Appends only, never reorders. That is the property that makes any arm
        // viable here: at 88.8% accuracy, of the questions a retrieval change
        // touches roughly five times more are already CORRECT than are wrong,
        // so perturbing the existing order loses more than it gains. HyDE was
        // significant at p=6.2e-13 and still negative in expectation for
        // exactly that reason.
        let kgFactFetched = 0
        let kgFactMs = 0
        // memoryId -> the closest fact sentence and its cosine similarity.
        // Read by the rerank stage below so the cross-encoder can score the text
        // that actually matched, not only the turn it was derived from.
        const kgFactMatch = new Map<string, { sim: number, text: string }>()
        // Per-project override on top of the env gate, defaulting to on: this
        // narrows the arm where a project asks for it and never widens it.
        if (kgFactIndexEnabled() && (tuned.retrieval?.kgFactIndex ?? true)) {
            const kf0 = Date.now()
            try {
                // Local seen-set: the dep-boost block's `have` is scoped to that
                // block, and this arm deliberately runs outside it so it is not
                // silently inert whenever DEP_BOOST is off.
                const kfHave = new Set(candidates.map((c) => c.id))
                // Keep the cosine and the sentence, not just the id.
                //
                // This arm used to select the memoryId alone and insert the row
                // with `0::float8 AS similarity`. It ordered candidates BY
                // cosine distance and then discarded that distance, so a fact
                // that matched the question perfectly entered the pool carrying
                // no affinity to it whatsoever.
                //
                // That is fatal on both paths. similarity is 40% of
                // computeMemoryScore, so with rerank off a fact candidate can
                // only score on recency and importance and is guaranteed to
                // sink. With rerank on it survives only if the cross-encoder
                // rescues it -- and the cross-encoder is handed `c.content`,
                // the raw source turn, which by construction need not contain
                // the fact.
                //
                // Measured on locomo_6: "James got strikes at bowling on March
                // 16, 2022" ranks 5th by cosine here, comfortably inside the
                // 15-candidate budget, and the question it answers outright is
                // unretrievable at any rank. Both defects had to be fixed
                // together -- removing either alone leaves the other burying it,
                // which is why turning rerank off made this LOOK like a rerank
                // problem and was not.
                const factRows = await ds.query(
                    `SELECT DISTINCT ON ("memoryId")
                            "memoryId",
                            1 - ("embedding" <=> $1::vector) AS "factSim",
                            "question" AS "factText"
                       FROM "memory_query_index"
                      WHERE "platformId" = $2
                        AND "generator" = $3
                        AND ($4::text IS NULL OR "projectId" = $4)
                        AND ($5::text IS NULL OR "brainId" = $5)
                        AND "embedding" IS NOT NULL
                      ORDER BY "memoryId", "embedding" <=> $1::vector
                      LIMIT $6`,
                    [embeddingStr, platformId, KG_FACT_GENERATOR,
                        projectId, brainId ?? null, kgFactTopN()],
                ) as Array<{ memoryId: string, factSim: number, factText: string }>
                for (const r of factRows) {
                    const prev = kgFactMatch.get(r.memoryId)
                    // DISTINCT ON already keeps the closest fact per memory, but
                    // guard anyway so a query-shape change cannot silently start
                    // recording a weaker fact than the one that matched.
                    if (prev === undefined || r.factSim > prev.sim) {
                        kgFactMatch.set(r.memoryId, { sim: r.factSim, text: r.factText })
                    }
                }
                // RANK-SPACE, NOT SCORE-SPACE.
                //
                // A fact cosine and a dense cosine are not the same quantity. A
                // fact sentence is ~6 words and a conversational turn is ~40, and
                // a short document concentrates its embedding on the few tokens
                // it contains, so fact cosines sit systematically higher. Writing
                // the raw fact cosine into `similarity` therefore does not say
                // "this is a better match", it says "this is a shorter document".
                //
                // Measured: injecting raw fact cosines cost -2.0pts of answer
                // coverage at top-5 and -0.4 at top-50 across ~1,500 questions,
                // consistently and at every page size, because over-scored fact
                // candidates displaced genuine dense matches.
                //
                // So align on RANK: the i-th best fact takes the similarity of
                // the i-th best dense candidate. That is the same rank-space
                // reasoning as the RRF block below ("RRF fuses the two ORDERINGS,
                // so the score scales stop mattering"), applied where the arm
                // actually injects, and it works under `blend` too, which is the
                // default fusion mode and the one this corpus runs.
                const denseSorted = candidates
                    .map((c) => c.similarity)
                    .sort((a, b) => b - a)
                const factWeight = Number(process.env.AP_MEMORY_KG_FACT_WEIGHT ?? 1)
                const simForFactRank = (rank0: number): number => {
                    if (denseSorted.length === 0) return 0
                    const at = denseSorted[Math.min(rank0, denseSorted.length - 1)]
                    return at * factWeight
                }

                // Deliberately NOT lifting the similarity of memories the dense
                // arm already found. They carry a dense score computed on the
                // same footing as their competitors; replacing it with a fact
                // cosine is the same scale error, and it moves candidates that
                // were already ranked correctly.
                const factOrder = factRows.map((r) => r.memoryId)
                const missing = factOrder.filter((id) => !kfHave.has(id))
                if (missing.length > 0) {
                    const kfParams: unknown[] = [missing]
                    let kfSql = `
                        SELECT ${CANDIDATE_COLUMNS_DATED},
                               0::float8 AS similarity
                          FROM "clawdbot_memory_item"
                         WHERE "id" = ANY($1::text[])
                           `
                    // Same scope predicates as the dense query: a second path to
                    // memory rows must not be able to drift from brain isolation.
                    kfSql = appendScopeAndStatus(kfSql, kfParams)
                    const kfItems = await ds.query(kfSql, kfParams) as typeof candidatesRaw
                    for (const r of kfItems) {
                        if (kfHave.has(r.id)) continue
                        const cand = toCandidate(r)
                        // Rank-aligned, not raw. The SQL selects
                        // `0::float8 AS similarity` only to satisfy the shared
                        // row shape; leaving that zero made the arm inert, and
                        // writing the raw fact cosine over-scored it. The
                        // candidate's ordinal among the FACT results is the part
                        // that carries signal, so spend that and nothing else.
                        cand.similarity = simForFactRank(factOrder.indexOf(r.id))
                        candidates.push(cand)
                        kfHave.add(r.id)
                        kgFactFetched++
                    }
                }
            }
            catch (err) {
                // Additive and fail-soft: without it the page is what it is today.
                log.warn({ err }, 'kg fact arm skipped')
            }
            kgFactMs = Date.now() - kf0
        }

        // Cross-encoder rerank (issue #191) — the precision stage the SaaS
        // hybrid path was missing (the gRPC keyword path already had it). After
        // the hybrid blend, take the strongest candidates and rescore each
        // (query, content) pair with the cross-encoder, then fold that precise
        // relevance signal into `similarity` (blend is tunable) so the final
        // scope-weighted sort below picks the actually-relevant rows before we
        // slice to `limit`. Fully fail-soft: rerankDocuments never throws and
        // returns null on any error/timeout, and this whole block is guarded —
        // a reranker outage degrades to today's hybrid order, never an error.
        let reranked = false
        if (rerankEnabled && candidates.length > 0) {
            try {
                const rerankStart = Date.now()
                // Choose the pool by current (hybrid) similarity so the
                // cross-encoder spends its bounded budget on the best candidates.
                // These are refs into `candidates`, so mutating similarity here
                // updates the originals the final sort reads.
                const pool = [...candidates]
                    .sort((a, b) => b.similarity - a.similarity)
                    .slice(0, rerankTopN())
                // Score the FACT SENTENCE too, where one matched.
                //
                // The cross-encoder was only ever shown `c.content`, the raw
                // source turn. A fact-derived candidate is therefore judged on
                // text that need not contain the fact at all. The clearest case
                // measured here: session extraction resolved
                //
                //     John --has_been_playing_for--> drums [2022-02]
                //
                // from the turn "I've been playing for a month now, it's been
                // tough but fun." That turn is the gold evidence, and scoring it
                // against "When did John resume playing drums in his adulthood?"
                // gives nearly nothing -- the words are simply not there. The
                // fact sentence answers the question outright.
                //
                // So each fact-derived candidate contributes a SECOND document
                // and keeps the better of the two scores. Taking the max rather
                // than replacing means a fact can only ever rescue a candidate,
                // never demote one whose turn text was already the stronger
                // match. Bounded by kgFactTopN (15) extra documents against a
                // 300-document pool, so the added cross-encoder cost is ~5%.
                const factDocs: Array<{ poolIdx: number, text: string }> = []
                pool.forEach((c, i) => {
                    const m = kgFactMatch.get(c.id)
                    if (m !== undefined && m.text) factDocs.push({ poolIdx: i, text: m.text })
                })
                const scores = await rerankDocuments(
                    query,
                    [...pool.map((c) => c.content), ...factDocs.map((f) => f.text)],
                    log,
                )
                if (scores) {
                    // Fold each fact score back onto its candidate before the
                    // normalisation below, so both documents are compared on one
                    // scale rather than two.
                    factDocs.forEach((f, j) => {
                        const s = scores[pool.length + j]
                        const cur = scores[f.poolIdx]
                        if (Number.isFinite(s) && (!Number.isFinite(cur) || s > cur)) {
                            scores[f.poolIdx] = s
                        }
                    })
                }
                if (scores) {
                    // Min-max normalise so the cross-encoder score is comparable
                    // to the 0..1 hybrid similarity regardless of the model's range.
                    // Only over the POOL slice: the appended fact documents have
                    // already been folded into their candidates above, and
                    // letting them stretch the span here would rescale every
                    // other candidate's score for no reason.
                    const finite = scores.slice(0, pool.length).filter((s) => Number.isFinite(s))
                    const max = finite.reduce((m, s) => Math.max(m, s), Number.NEGATIVE_INFINITY)
                    const min = finite.reduce((m, s) => Math.min(m, s), Number.POSITIVE_INFINITY)
                    const span = Math.max(max - min, 1e-6)
                    const blend = rerankBlend()
                    let applied = 0
                    pool.forEach((c, i) => {
                        const s = scores[i]
                        if (Number.isFinite(s)) {
                            const rr = Math.max(0, Math.min(1, (s - min) / span))
                            c.similarity = blend * rr + (1 - blend) * c.similarity
                            applied++
                        }
                    })
                    reranked = applied > 0
                    rerankMs = Date.now() - rerankStart
                    log.debug({ pool: pool.length, applied, blend, ms: rerankMs },
                        'hybrid search rerank applied')
                }
            }
            catch (err) {
                // Belt-and-braces: rerankDocuments already swallows its errors,
                // but never let the precision stage break a search.
                log.warn({ err }, 'hybrid search rerank step failed — keeping hybrid order')
            }
        }

        // ── Rank-space fusion (RRF) ──────────────────────────────────────
        //
        // The rerank blend above does not COMBINE the KG signal with the
        // cross-encoder, it OVERWRITES it:
        //     similarity = blend*rr + (1 - blend)*similarity
        // At blend=0.7 that keeps 30% of a boost worth ~0.05 against a rerank
        // term spanning 0.7 — about 47:1. The consequence is measured, not
        // theoretical: the dep boost is worth +61 questions at all@1
        // (p=0.000297) with rerank OFF and is invisible with it ON, and two
        // separate KG improvements (light-verb keys; a full 6,076-memory
        // re-extraction adding 12,176 edges) each moved the customer number by
        // less than half a point because the channel is blocked downstream.
        //
        // RRF fuses the two ORDERINGS, so the score scales stop mattering.
        //
        // The result is min-max normalised back into [0,1] before it is written
        // to `similarity`, because `computeMemoryScore` clamps similarity and
        // weighs it against recency and importance — writing raw RRF values
        // (~0.016) there would let those terms silently dominate the order.
        // The FACT arm is a third ordering and belongs here too. It was fused
        // only by writing a score into `similarity`, which is precisely the
        // "blend OVERWRITES rather than combines" failure this block exists to
        // fix — and the block never fired for it, because it required kgBoost to
        // be non-empty. So a run with the fact arm on and the dep boost off got
        // no rank-space fusion at all.
        const kgFactRankable = kgFactMatch.size > 0
        if (fusionMode === 'rrf' && candidates.length > 0
            && ((kgBoost !== null && kgBoost.size > 0) || kgFactRankable)) {
            const K = Number(process.env.AP_MEMORY_RRF_K ?? 60)
            const wKg = tuned.retrieval?.fusionKgWeight
                ?? Number(process.env.AP_MEMORY_RRF_KG_WEIGHT ?? 1)
            const wFact = Number(process.env.AP_MEMORY_RRF_FACT_WEIGHT ?? 1)

            const rrRank = new Map<string, number>()
            ;[...candidates]
                .sort((a, b) => b.similarity - a.similarity)
                .forEach((c, i) => rrRank.set(c.id, i + 1))

            const kgRank = new Map<string, number>()
            if (kgBoost !== null) {
                [...candidates]
                    .filter((c) => (kgBoost!.get(c.id) ?? 0) > 0)
                    .sort((a, b) => (kgBoost!.get(b.id) ?? 0) - (kgBoost!.get(a.id) ?? 0))
                    .forEach((c, i) => kgRank.set(c.id, i + 1))
            }

            // Fact ordering, by the cosine against the fact SENTENCE. Only its
            // order is used, never its magnitude — that magnitude is the thing
            // that is not comparable across document lengths.
            const factRank = new Map<string, number>()
            ;[...candidates]
                .filter((c) => kgFactMatch.has(c.id))
                .sort((a, b) => (kgFactMatch.get(b.id)?.sim ?? 0)
                    - (kgFactMatch.get(a.id)?.sim ?? 0))
                .forEach((c, i) => factRank.set(c.id, i + 1))

            const fused = new Map<string, number>()
            for (const c of candidates) {
                const rr = rrRank.get(c.id) ?? (candidates.length + 1)
                const kg = kgRank.get(c.id)
                const kf = factRank.get(c.id)
                // A candidate an arm never touched contributes nothing from that
                // arm rather than being penalised for it.
                fused.set(c.id, 1 / (K + rr)
                    + (kg === undefined ? 0 : wKg / (K + kg))
                    + (kf === undefined ? 0 : wFact / (K + kf)))
            }
            const vals = [...fused.values()]
            const lo = Math.min(...vals)
            const hi = Math.max(...vals)
            const span = Math.max(hi - lo, 1e-9)
            for (const c of candidates) {
                c.similarity = ((fused.get(c.id) ?? lo) - lo) / span
            }
            rrfApplied = kgRank.size
        }

        const nowMs = Date.now()
        const scored = candidates
            .map((c) => ({ ...c, score: computeMemoryScore(c, nowMs) }))
            .sort((a, b) => b.score - a.score)

        // DATE-SCOPED NARROWING.
        //
        // When the question pins a time, show the model memories FROM that time
        // first — do not just reorder the same 50.
        //
        // Boosting rank was measured and did not work. It moved in-window
        // memories up (24 improved, median rank 14 -> 10) and fixed 1 of 10
        // time-pinned failures. The case that settles it:
        //
        //   "Which activity do Evan and Sam plan on doing together..."
        //      in-window memory at rank 1 -> rank 1, answer still WRONG
        //
        // Rank was never the constraint. 73% of time-pinned failures already had
        // an in-window memory in the returned 50. The model is handed 50 dated
        // memories spanning years and selects on topical similarity rather than
        // on time, so a correct memory at rank 1 does not help.
        //
        // So change WHAT IS SHOWN, not its order: reserve a share of the page
        // for in-window rows, then fill from the rest. This is narrowing rather
        // than filtering — out-of-window memories still appear, so a mis-parsed
        // window costs a few slots instead of the answer, and it only engages
        // for the ~14% of questions that pin a date at all.
        let ordered = scored
        let dateWindowShown = 0
        if (dateWindow !== null) {
            const lo = dateWindow.start.getTime()
            const hi = dateWindow.end.getTime()
            const inWin: typeof scored = []
            const rest: typeof scored = []
            for (const c of scored) {
                const vf = c.validFrom ? Date.parse(String(c.validFrom)) : NaN
                // In-window by the memory's own date OR by a graph edge's
                // resolved event date. Without the second test the fact-date arm
                // fetches the right memory and then this step files it as
                // out-of-window — the memory is dated by its session, which is
                // exactly the date that does not match the question.
                const inByOwnDate = Number.isFinite(vf) && vf >= lo && vf < hi
                ;(inByOwnDate || eventDateInWindow.has(c.id) ? inWin : rest).push(c)
            }
            // Cap the reserved share so a wide window (a bare year) cannot evict
            // the whole page.
            const reserve = Math.min(inWin.length, Math.ceil(limit * dateWindowPageShare()))
            if (reserve > 0) {
                ordered = [...inWin.slice(0, reserve), ...rest, ...inWin.slice(reserve)]
                dateWindowShown = reserve
            }
        }
        // ── PAGE QUALITY ────────────────────────────────────────────────
        //
        // Two cheap fixes applied to the page itself, before it is sliced.
        // Both matter most at SMALL k, which is where the caller's token bill
        // actually lives: at k=50 a wasted slot is 2% of the page, at k=5 it is
        // 20% of it.

        // 1. DROP NEAR-DUPLICATE TURNS.
        //
        // Conversational corpora restate the same fact repeatedly, and dense
        // retrieval loves restatements: they are all similar to the query for
        // the same reason. So the best-matching instance arrives with several
        // paraphrases of itself and crowds out the DISTINCT facts a multi-item
        // question needs. Measured: multi-item golds score 66.1% strict against
        // 91.3% under partial credit -- we answer with one item because the page
        // holds one item several times.
        //
        // Signature is the first 8 content words of 4+ characters: cheap, and
        // it collapses "I went bowling and got 2 strikes" against "Yesterday I
        // went bowling, got 2 strikes!" without touching genuinely different
        // memories.
        const dedupeOn = tuned.retrieval?.dedupePage ?? true
        let pageDeduped = 0
        const deduped = !dedupeOn ? ordered : (() => {
            const seen = new Set<string>()
            const keep: typeof ordered = []
            for (const c of ordered) {
                const sig = (c.content ?? '').toLowerCase()
                    .match(/[a-z]{4,}/g)?.slice(0, 8).join(' ') ?? ''
                // No signature (very short memory) is never treated as a
                // duplicate -- collapsing those would silently drop distinct
                // one-word facts.
                if (sig.length > 0 && seen.has(sig)) {
                    pageDeduped++; continue 
                }
                if (sig.length > 0) seen.add(sig)
                keep.push(c)
            }
            return keep
        })()

        const ranked = deduped.slice(offset, offset + limit)

        // 2. ATTACH THE FACT THAT MATCHED.
        //
        // kgFactMatch already holds the sentence that caused this row to be
        // retrieved. Handing back only the raw turn makes the caller re-derive
        // what we already resolved -- and for a memory-only product, the
        // resolved fact IS the deliverable.
        for (const r of ranked) {
            const m = kgFactMatch.get(r.id)
            if (m !== undefined) {
                (r as unknown as { matchedFact?: string | null }).matchedFact = m.text
            }
        }

        // ...AND TO EVERY OTHER ROW ON THE PAGE THAT HAS ONE.
        //
        // kgFactMatch only holds what the fact ARM matched -- its own top-15 by
        // cosine. A memory the DENSE arm found therefore came back with no fact
        // even when one existed, which is most of the page.
        //
        // Observed on the question this feature was built for: "When did John
        // resume playing drums in his adulthood?" returned the answering memory
        // ("I've been playing for a month now") at rank 5 with NO fact, while a
        // less relevant row got one. The resolved fact -- "John has been playing
        // for drums in February 2022" -- existed the whole time and was attached
        // to a memory the arm happened to rank, not the one that mattered.
        //
        // One query, bounded by page size, ordered by distance to the same query
        // vector so a memory with several facts contributes its most relevant.
        if (kgFactIndexEnabled() && ranked.length > 0 && embeddingStr != null) {
            const needFacts = ranked
                .filter((r) => (r as unknown as { matchedFact?: string }).matchedFact == null)
                .map((r) => r.id)
            if (needFacts.length > 0) {
                try {
                    const extra = await ds.query(
                        `SELECT DISTINCT ON ("memoryId") "memoryId", "question"
                           FROM "memory_query_index"
                          WHERE "generator" = $2
                            AND "memoryId" = ANY($3::text[])
                            AND "embedding" IS NOT NULL
                          ORDER BY "memoryId", "embedding" <=> $1::vector`,
                        [embeddingStr, KG_FACT_GENERATOR, needFacts],
                    ) as Array<{ memoryId: string, question: string }>
                    const byId = new Map(extra.map((r) => [r.memoryId, r.question]))
                    for (const r of ranked) {
                        const row = r as unknown as { matchedFact?: string | null }
                        if (row.matchedFact == null) {
                            const f = byId.get(r.id)
                            if (f !== undefined) row.matchedFact = f
                        }
                    }
                }
                catch (err) {
                    // Additive: without it the page is what it was before.
                    log.warn({ err }, 'page fact attach skipped')
                }
            }
        }

        // ── FIRST-PERSON RESOLUTION ─────────────────────────────────────
        //
        // Say whose "my" it is, on the way out.
        //
        // A stored turn reads "Melanie: Oliver hid his bone in my slipper", so
        // the best answer a consumer can give to "where did Oliver hide his
        // bone" is "in my slipper" -- true, and useless to everyone who is not
        // Melanie. We hold both halves of that join: the speaker is on the row
        // AND leads the content. Making the caller do it themselves is us
        // storing who spoke and then declining to use it.
        //
        // Applied to the RETURNED page only. The stored row keeps the words the
        // person actually said, because "what did she say" and "what did we
        // decide she meant" are different questions and we should be able to
        // answer the first one. See first-person.ts for why "our" is excluded
        // and how the ambiguity guard is drawn.
        if (tuned.retrieval?.firstPersonResolution ?? true) {
            for (const r of ranked) {
                const row = r as unknown as { content?: string | null, speaker?: string | null }
                // Prefer the column, fall back to the prefix in the text: the
                // column is 99.9% populated on a clean ingest but older rows
                // predate it, and their content still opens "Name: ...".
                const who = row.speaker ?? parseSpeaker(row.content)
                if (who != null) row.content = resolveFirstPerson(row.content, who)
            }
        }

        // ── COVERAGE SIGNAL ─────────────────────────────────────────────
        //
        // Tell the caller what we are NOT showing them.
        //
        // Page size is the caller's cost dial, but they cannot set it sensibly
        // without knowing whether a bigger page would have contained anything.
        //
        // Re-measured on the clean corpus, and the earlier reading here did not
        // survive. It said k=10 was BETTER for temporal (+2.9); paired McNemar
        // now puts k=10 at 0 gained / 10 lost on temporal (p=0.002) and -14
        // overall (p=0.034). What changed is the corpus, not the retriever: no
        // memory carried an absolute date back then, so temporal answering was
        // broken regardless of page size and could not be damaged by shrinking
        // it. Now that every memory is date-stamped, temporal depends on the
        // right dated row landing on the page, and breadth started to matter.
        //
        // k=25 is a different story -- indistinguishable from k=50 on both
        // rubrics (p=1.0 competitive, p=0.31 strict) for 41% fewer input
        // tokens. So a bigger page is still not uniformly better; the knee just
        // sits between 10 and 25 rather than below 10. The signal is what tells
        // those cases apart.
        //
        // We do NOT try to infer it from the question. A regex over question
        // form ("what/which things", "all", "both") reached 73% precision at
        // 25% recall against whether the gold actually lists several items:
        // it would escalate 11% of questions and miss 367 that needed it.
        // Question shape does not predict answer shape, so the caller decides
        // and we supply the fact they need.
        //
        // DEFAULT OFF -- THIS SIGNAL DOES NOT DISCRIMINATE. Measured across
        // enumeration vs single-fact questions at three thresholds:
        //
        //   kind     s@10     >=.98  >=.95  >=.90
        //   ENUM    0.6240       1      3     18
        //   ENUM    0.5669      10     40     40
        //   single  0.5717       8     40     40
        //   single  0.5586      38     40     40
        //
        // The two classes overlap completely at every band. The near-miss count
        // tracks how flat a given query's score distribution happens to be, not
        // whether the answer needs several items -- so no threshold separates
        // "there is more to say" from "there are more rows". Counting only
        // DISTINCT withheld rows was tried and changed 33 to 31.
        //
        // Kept behind a flag rather than deleted because the shape is right and
        // only the evidence is wrong: an agent does need to know what is being
        // withheld. The multiplicity it needs lives in the GRAPH -- how many
        // distinct objects a subject has for a predicate -- which is subject
        // enumeration, already built and toggleable per project. That is where
        // this should be measured next, not in the score distribution.
        //
        // "Near miss" = scored within COVERAGE_BAND of the last row we DID
        // return.
        // DISTINCT near-misses only.
        //
        // First cut of this counted every near-miss by score and reported ~32 of
        // ~42 on every query -- both "what events has Caroline attended?" and
        // "when did John get his dog Max?" came back with thirty-something.
        // A signal that always says "lots more available" carries no
        // information and would train an agent to escalate every time, which is
        // the opposite of the point.
        //
        // What the caller needs to know is not "more rows exist" but "more
        // DISTINCT things exist" -- the enumeration question. So count only
        // withheld rows whose content signature is not already represented on
        // the page, reusing the dedupe signature so the two agree by
        // construction.
        let withheld = 0
        if (ranked.length > 0 && deduped.length > ranked.length) {
            const cut = ranked[ranked.length - 1].score
            const band = Number(process.env.AP_MEMORY_COVERAGE_BAND ?? 0.9)
            const sigOf = (c: { content?: string | null }): string =>
                (c.content ?? '').toLowerCase().match(/[a-z]{4,}/g)?.slice(0, 8).join(' ') ?? ''
            const onPage = new Set(ranked.map(sigOf).filter((x) => x.length > 0))
            const seen = new Set<string>()
            for (const c of deduped.slice(ranked.length)) {
                if (c.score < cut * band) continue
                const sig = sigOf(c)
                if (sig.length === 0 || onPage.has(sig) || seen.has(sig)) continue
                seen.add(sig)
                withheld++
            }
        }

        // Carried as one synthetic row rather than a response envelope: the
        // contract is MemorySearchResult[], every existing caller (MCP, SDKs,
        // the benchmark harness) reads it, and the subject-enumeration arm
        // already established this shape. A caller that ignores `source:
        // 'coverage'` is unaffected.
        if (withheld > 0 && (tuned.retrieval?.coverageSignal ?? false)) {
            ranked.push({
                id: `coverage-${apId()}`,
                chatbotId: null,
                locationId: null,
                type: 'fact',
                // PAGINATION FOR AN AGENT. A human paginator says "1-10 of
                // 47, next page"; an agent needs the same three facts in words
                // it can act on: what it has, what exists, and the exact call
                // that fetches the rest. Without the third part the signal is
                // trivia -- the agent knows it is missing something and cannot
                // do anything about it.
                content: `Coverage: showing ${ranked.length} of about `
                    + `${ranked.length + withheld} relevant memories. `
                    + `${withheld} more scored nearly as well and were not returned. `
                    + `To see them, repeat this search with offset=${offset + ranked.length}, `
                    + 'or with a larger limit. Do this when the question asks for '
                    + 'several things and the answer so far names only one.',
                category: null,
                importance: 1,
                source: 'coverage',
                chatIdentityId: null,
                scope: MemoryScope.PROJECT,
                status: MemoryStatus.CONFIRMED,
                confidence: 0.5,
                similarity: 0,
                score: 0,
                subjectContactId: null,
                validFrom: null,
                validTo: null,
                learnedAt: null,
                lastAccessedAt: null,
                accessCount: null,
            } as unknown as typeof ranked[number])
        }

        // Bump access timestamps so frequently-used memories stay "fresh"
        // in the recency component on the next retrieval.
        bumpLastAccessed(ranked.map((r) => r.id), log)

        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'search',
            query,
            scope: scope ?? null,
            memoryIds: ranked.map((r) => r.id),
            metadata: { locationId, chatbotId, chatIdentityId, asOf, useHybrid, alpha, reranked },
        })

        // Search latency breakdown — embed is the known dominant cost on a
        // cache miss (network round-trip to the embed box), kNN/BM25 are the
        // two serial SQL round-trips, rerank the optional cross-encoder HTTP
        // hop. `otherMs` catches scoring/fusion/hydrate glue. Debug per search;
        // a warn over the slow threshold gives prod slow-search visibility
        // without turning debug on.
        const totalMs = Date.now() - tPipe0
        const timing = {
            totalMs, embedMs, knnMs, bm25Ms, depBoostMs, rerankMs,
            otherMs: Math.max(0, totalMs - embedMs - knnMs - bm25Ms - depBoostMs - rerankMs),
            candidates: candidates.length, returned: ranked.length,
            // `depBoosted` distinguishes "the boost ran" from "the boost is
            // configured": the whole block is fail-soft, so without this a
            // sidecar outage looks identical to the feature being off — which
            // is exactly how the reranker regression stayed invisible for
            // 1,869 calls.
            useHybrid, reranked, depBoosted: depBoostMs > 0, depBoostHits, depBoostKeys,
            kgFetched, kgFetchMs,
            d2qFetched, d2qMs,
            temporalVariantFetched, temporalVariantMs,
            kgFactFetched, kgFactMs,
            // Emitted so the arm is verifiable from BEHAVIOUR, not from a flag
            // reading "true". Three things claimed to be enabled today while
            // doing nothing, and one claimed to help while costing 19 points.
            dateWindowFetched, dateWindowBoosted, dateWindowShown, dateWindowMs,
            // Separate counter from dateWindowFetched: these come from EDGE
            // event dates, so a run where one is zero and the other is not is
            // the signal that the two date sources disagree.
            factDateFetched, eventDateInWindow: eventDateInWindow.size,
            pageDeduped, withheld, factsAttached: ranked.filter((r) =>
                (r as unknown as { matchedFact?: string }).matchedFact != null).length,
            fusion: fusionMode, rrfApplied,
        }
        log.debug(timing, 'memory search latency')
        if (totalMs > SEARCH_SLOW_MS) log.warn(timing, 'slow memory search')

        // Subject-anchored enumeration, appended as synthetic results.
        //
        // Carried as MemorySearchResult rows rather than a new response field so
        // every existing caller — MCP, the SDKs, the benchmark harness — sees
        // them without a contract change. They are marked `source: 'subject'`
        // and scored below the ranked rows, so a caller that ignores them is
        // unaffected and one that reads them gets the aggregate.
        // Per-project override on top of the env gate, defaulting to the env
        // value: this can narrow the arm or, where a project opts in, enable it
        // for measurement without a deploy.
        const subjectEnumOn = tuned.retrieval?.subjectEnum ?? subjectEnumerationEnabled()
        const subjectValues = subjectEnumOn
            ? await enumerateSubjectValues({
                platformId, projectId, query,
                queryPredicates: depQueryPredicates,
                limit: subjectEnumerationLimit(), log, force: true,
            })
            : []
        if (subjectValues.length > 0) {
            log.debug({ count: subjectValues.length }, 'subject enumeration hit')
            return [
                ...ranked,
                {
                    id: `subject-enum-${apId()}`,
                    chatbotId: null,
                    locationId: null,
                    type: 'fact',
                    // One row, not N: the aggregate IS the answer, and N rows
                    // would be truncated by the caller's top-k the same way the
                    // source memories already were.
                    content: `Known facts about this subject: ${subjectValues.join(', ')}`,
                    category: null,
                    importance: 5,
                    source: 'subject',
                    chatIdentityId: null,
                    scope: MemoryScope.PROJECT,
                    status: MemoryStatus.CONFIRMED,
                    confidence: 0.7,
                    similarity: 0,
                    score: 0,
                    subjectContactId: null,
                    validFrom: null,
                    validTo: null,
                    learnedAt: null,
                } as unknown as MemorySearchResult,
            ]
        }

        return ranked
    },

    /**
     * List memories with hierarchical filtering.
     */
    async list(params: {
        projectId: string | null
        platformId?: string
        chatbotId?: string
        locationId?: string
        chatIdentityId?: string
        type?: MemoryItemType
        scope?: MemoryScope
        status?: MemoryStatus
        source?: MemoryItemSource
        brainId?: string
        workingMemoryOnly?: boolean
        /** KG facet: only memories carrying an edge whose subject is this entity. */
        subjectId?: string
        /** KG facet: only memories carrying an edge with this predicate. */
        predicate?: string
        limit?: number
        offset?: number
        asOf?: string
        actor?: string
        /**
         * Audience ids the CALLER holds, from `readableAudiences(principal)`.
         * Same fail-safe default as `search` and `getOne`: omitted means
         * unrestricted rows only.
         */
        audience?: string[]
    }): Promise<ClawdbotMemoryItem[]> {
        const { projectId, platformId, chatbotId, locationId, chatIdentityId, type, scope, status, source, brainId, workingMemoryOnly, subjectId, predicate, asOf, limit = 50, offset = 0, actor = 'system', audience } = params

        // Audit only when we have a platformId — without it we can't
        // attribute the read to a tenant.
        const recordAudit = (rows: ClawdbotMemoryItem[]): void => {
            if (!platformId) return
            memoryAuditService(log).record({
                platformId,
                projectId,
                actor,
                eventType: 'list',
                scope: scope ?? null,
                memoryIds: rows.map((r) => r.id),
                metadata: { type, status, source, asOf, locationId, chatbotId, chatIdentityId },
            })
        }

        // Without asOf, the simple TypeORM where path stays the hot path.
        // With asOf, we drop down to raw SQL to express the bi-temporal
        // predicate cleanly — TypeORM's MoreThan/LessThan composition for
        // three-column "valid at T" queries is uglier than this.
        //
        // KG facet filters (subjectId / predicate) take the same SQL path: they
        // need an EXISTS against memory_edge, and routing them here keeps the
        // TypeORM hot path untouched rather than converting it to a query
        // builder for a filter most requests never use.
        if (asOf || subjectId || predicate) {
            const ds = databaseConnection()
            const conditions: string[] = []
            const sqlParams: unknown[] = []
            let paramIdx = 1

            if (platformId) {
                conditions.push(`"platformId" = $${paramIdx++}`); sqlParams.push(platformId) 
            }
            if (projectId) {
                conditions.push(`"projectId" = $${paramIdx++}`); sqlParams.push(projectId) 
            }
            if (chatbotId) {
                conditions.push(`"chatbotId" = $${paramIdx++}`); sqlParams.push(chatbotId) 
            }
            if (locationId) {
                conditions.push(`"locationId" = $${paramIdx++}`); sqlParams.push(locationId) 
            }
            if (chatIdentityId) {
                conditions.push(`"chatIdentityId" = $${paramIdx++}`); sqlParams.push(chatIdentityId) 
            }
            if (type) {
                conditions.push(`"type" = $${paramIdx++}`); sqlParams.push(type) 
            }
            if (scope) {
                conditions.push(`"scope" = $${paramIdx++}`); sqlParams.push(scope) 
            }
            if (status) {
                conditions.push(`"status" = $${paramIdx++}`); sqlParams.push(status) 
            }
            if (source) {
                conditions.push(`"source" = $${paramIdx++}`); sqlParams.push(source) 
            }
            if (workingMemoryOnly) {
                conditions.push('"brainId" IS NULL') 
            }
            else if (brainId) {
                conditions.push(`"brainId" = $${paramIdx++}`); sqlParams.push(brainId) 
            }

            if (asOf) {
                conditions.push(`"learnedAt" <= $${paramIdx++}::timestamptz`); sqlParams.push(asOf)
                conditions.push(`"validFrom" <= $${paramIdx++}::timestamptz`); sqlParams.push(asOf)
                conditions.push(`("validTo" IS NULL OR "validTo" > $${paramIdx++}::timestamptz)`); sqlParams.push(asOf)
            }

            // Facet filters: EXISTS rather than a join, so a memory carrying two
            // edges to the same subject is returned once instead of duplicated
            // into the page (which would silently shrink the page).
            // Retired edges are excluded so a facet's count and its filter agree.
            if (subjectId) {
                conditions.push(`EXISTS (SELECT 1 FROM "memory_edge" e
                    WHERE e."sourceMemoryId" = "clawdbot_memory_item"."id"
                      AND e."subjectId" = $${paramIdx++}
                      AND (e."validTo" IS NULL OR e."validTo" > now()))`)
                sqlParams.push(subjectId)
            }
            if (predicate) {
                conditions.push(`EXISTS (SELECT 1 FROM "memory_edge" e
                    WHERE e."sourceMemoryId" = "clawdbot_memory_item"."id"
                      AND e."predicate" = $${paramIdx++}
                      AND (e."validTo" IS NULL OR e."validTo" > now()))`)
                sqlParams.push(predicate)
            }

            // Row-level read access, on this branch as well as the hot path
            // below. A predicate that holds on only one of two query shapes
            // holds on neither — which shape runs is decided by whether the
            // caller passed `asOf` or a KG facet, and that is not an access
            // decision.
            conditions.push(audiencePredicate(`$${paramIdx++}`))
            sqlParams.push(audience ?? [])

            const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
            const sql = `
                SELECT * FROM "clawdbot_memory_item"
                ${whereClause}
                ORDER BY "importance" DESC, "created" DESC, "id" DESC
                LIMIT $${paramIdx++} OFFSET $${paramIdx}
            `
            sqlParams.push(limit, offset)
            const rows = await ds.query(sql, sqlParams) as ClawdbotMemoryItem[]
            recordAudit(rows)
            return rows
        }

        const where: Record<string, unknown> = {}
        if (platformId) where.platformId = platformId
        if (projectId) where.projectId = projectId
        if (chatbotId) where.chatbotId = chatbotId
        if (locationId) where.locationId = locationId
        if (chatIdentityId) where.chatIdentityId = chatIdentityId
        if (type) where.type = type
        if (scope) where.scope = scope
        if (status) where.status = status
        if (source) where.source = source
        if (workingMemoryOnly) where.brainId = IsNull()
        else if (brainId) where.brainId = brainId
        // Row-level read access. `Raw` rather than a query builder so the hot
        // path stays a `find` — see `audienceWhere`.
        where.audience = audienceWhere(audience ?? [])

        const rows = await memoryRepo().find({
            where,
            // Unique id tie-break so limit/offset pages never overlap/gap when
            // rows share importance+created (the QA smoke's "pages overlap" flake).
            order: { importance: 'DESC', created: 'DESC', id: 'DESC' },
            take: limit,
            skip: offset,
        })
        recordAudit(rows)
        return rows
    },

    /**
     * List memories pending review (flagged by negative ratings or pending confirmation).
     */
    /**
     * The steward adjudication queue: everything the system is unsure about,
     * in one place. Five intake types, each tagged with a `reviewReason` so the
     * UI can say *why* a memory needs attention:
     *   - induced_procedure — a pending PROCEDURE or FAILURE: reusable method
     *     the system induced rather than a fact it extracted. Split out because
     *     it is a different review job. A pending fact asks "is this true?"; a
     *     pending procedure asks "is this how we actually do this, and should a
     *     model be told to follow it?" A FAILURE is the same question inverted —
     *     "is this really a dead end, and should a model be steered off it?" —
     *     and both get injected as instructions once confirmed, so neither
     *     belongs in the same undifferentiated pile as an uncertain extraction.
     *   - pending        — awaiting first confirmation
     *   - flagged        — repeated negative feedback (>= 3)
     *   - low_confidence — auto-extracted, never human-confirmed, weak score
     *   - stale          — old and long-unrecalled (decay/forget candidate)
     * A row can match several; the CASE reports the highest-priority reason.
     * (Brain/scope conflicts join here once brain ingestion tags source tiers.)
     */
    async listPendingReview(params: {
        platformId: string
        projectId?: string
        limit?: number
        offset?: number
    }): Promise<ReviewQueueItem[]> {
        const ds = databaseConnection()
        const { platformId, projectId, limit = 50, offset = 0 } = params

        // Thresholds. Kept here (not per-request) so the queue is predictable;
        // promote to memory-settings if stewards need to tune them.
        const LOW_CONFIDENCE = 0.35
        const STALE_LEARNED_DAYS = 180
        const STALE_UNUSED_DAYS = 90

        const lowConfidence = `("status" = 'confirmed' AND "confirmedByUserId" IS NULL AND "confidence" < ${LOW_CONFIDENCE})`
        const stale = `("status" = 'confirmed' AND "learnedAt" < now() - interval '${STALE_LEARNED_DAYS} days' AND "lastAccessedAt" < now() - interval '${STALE_UNUSED_DAYS} days')`

        let sql = `
            SELECT *,
              CASE
                WHEN "status" = 'pending' AND "type" IN ('procedure', 'failure') THEN 'induced_procedure'
                WHEN "status" = 'pending' THEN 'pending'
                WHEN "negativeRatingCount" >= 3 THEN 'flagged'
                WHEN "confirmedByUserId" IS NULL AND "confidence" < ${LOW_CONFIDENCE} THEN 'low_confidence'
                ELSE 'stale'
              END AS "reviewReason",
              CASE
                WHEN "status" = 'pending' AND "type" IN ('procedure', 'failure') THEN 0
                WHEN "status" = 'pending' THEN 1
                WHEN "negativeRatingCount" >= 3 THEN 2
                WHEN "confirmedByUserId" IS NULL AND "confidence" < ${LOW_CONFIDENCE} THEN 3
                ELSE 4
              END AS "reviewPriority"
            FROM "clawdbot_memory_item"
            WHERE "platformId" = $1
              AND (
                "status" = 'pending'
                OR "negativeRatingCount" >= 3
                OR ${lowConfidence}
                OR ${stale}
              )
        `
        const sqlParams: unknown[] = [platformId]
        let paramIdx = 2

        if (projectId) {
            sql += ` AND "projectId" = $${paramIdx}`
            sqlParams.push(projectId)
            paramIdx++
        }

        sql += ` ORDER BY "reviewPriority" ASC, "negativeRatingCount" DESC, "created" DESC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`
        sqlParams.push(limit, offset)

        const rows = await ds.query(sql, sqlParams)
        // reviewPriority is an ordering helper only — drop it from the payload.
        return rows.map(({ reviewPriority: _drop, ...row }: ReviewQueueItem & { reviewPriority: number }) => row)
    },

    async delete(id: string, projectId: string | null): Promise<void> {
        const where: Record<string, unknown> = { id }
        if (projectId) where.projectId = projectId
        await memoryRepo().delete(where)
    },

    /**
     * Is this memory the given chat identity's own?
     *
     * Exists for the END-USER surface. `delete()` above scopes by project,
     * which is right for an operator console — a project admin may remove any
     * of the project's memory — and wrong for a person managing what is
     * remembered ABOUT THEM: at project scope, "forget this about me" is a
     * button that can delete somebody else's row.
     *
     * Returns false rather than throwing for a missing row, so the caller can
     * answer "not yours" and "does not exist" with the same 404 and not leak
     * which memories exist in a project to someone who cannot read them.
     */
    async isOwnedBy(params: {
        id: string
        projectId: string | null
        chatIdentityId: string
    }): Promise<boolean> {
        const owner = await this.ownershipOf(params)
        return owner != null && owner.chatIdentityId === params.chatIdentityId
    },

    /**
     * Who a memory belongs to, for authorization decisions.
     *
     * Returns null for a row that does not exist OR is outside the caller's
     * project — one indistinguishable answer, so a caller who cannot read a
     * project cannot use 404-vs-403 to discover which memory ids it holds.
     */
    async ownershipOf(params: {
        id: string
        projectId: string | null
    }): Promise<{ scope: MemoryScope, chatIdentityId: string | null } | null> {
        const row = await memoryRepo().findOne({
            where: { id: params.id },
            select: { id: true, projectId: true, chatIdentityId: true, scope: true },
        })
        if (row == null) return null
        if (params.projectId != null && row.projectId !== params.projectId) return null
        return { scope: row.scope, chatIdentityId: row.chatIdentityId ?? null }
    },

    /**
     * Bulk-delete all of a brain's content (its brainId-tagged memory). Used to
     * purge a brain before a clean re-seed. Optionally also drops the project's
     * knowledge-graph (edges + entities) so the structural builder rebuilds it
     * clean. Scoped to (projectId, brainId) — never touches other brains.
     */
    async deleteByBrain(params: {
        projectId: string
        brainId: string
        purgeGraph?: boolean
        /** When true, delete this project's UNTAGGED (working-memory) items —
         * brainId IS NULL — instead of the named brain. Lets an operator clear
         * pre-tagging cruft from a dedicated project for a clean re-seed. */
        workingMemoryOnly?: boolean
    }): Promise<{ items: number, purgedGraph: boolean }> {
        const del = await memoryRepo().delete(
            params.workingMemoryOnly
                ? { projectId: params.projectId, brainId: IsNull() }
                : { projectId: params.projectId, brainId: params.brainId },
        )
        if (params.purgeGraph) {
            const ds = databaseConnection()
            await ds.query('DELETE FROM "memory_edge" WHERE "projectId" = $1', [params.projectId])
            await ds.query('DELETE FROM "memory_entity" WHERE "projectId" = $1', [params.projectId])
        }
        return { items: del.affected ?? 0, purgedGraph: !!params.purgeGraph }
    },

    /**
     * Backfill the STRUCTURAL knowledge graph for already-ingested items.
     * Runs the deterministic company-fact builder (NO LLM, idempotent via the
     * per-(company,concept,year) dedupeKey) over structured items that don't yet
     * have a source edge — the fix for brains seeded before the write-path built
     * the graph. Bounded per call (returns `remaining`) so the caller loops
     * without blowing the LB timeout. Not gated by the extraction flags — the
     * structural path is free and safe regardless.
     */
    async backfillStructuralGraph(params: {
        platformId: string
        projectId: string
        brainId?: string
        limit?: number
    }): Promise<{ processed: number, edgesBefore: number, edgesAfter: number, remaining: number }> {
        const limit = Math.min(Math.max(1, params.limit ?? 300), 1000)
        const ds = databaseConnection()
        const brainClause = params.brainId ? 'AND m."brainId" = $2' : ''
        const args = params.brainId ? [params.projectId, params.brainId] : [params.projectId]
        // Structured company facts (subject.kind = 'company') with no edge yet.
        const backlogSql = `FROM "clawdbot_memory_item" m
            WHERE m."projectId" = $1 ${brainClause}
              AND m."metadata"->'subject'->>'kind' = 'company'
              AND NOT EXISTS (SELECT 1 FROM "memory_edge" e WHERE e."sourceMemoryId" = m."id")`
        const rows = await ds.query(`SELECT m."id" ${backlogSql} LIMIT ${limit}`, args) as Array<{ id: string }>
        const edgesBefore = Number((await ds.query('SELECT count(*)::int AS c FROM "memory_edge" WHERE "projectId" = $1', [params.projectId]))[0].c)
        for (const { id } of rows) {
            const item = await memoryRepo().findOneBy({ id })
            if (!item) continue
            try {
                await buildStructuralGraphForItem({ item, platformId: params.platformId, projectId: params.projectId, log })
            }
            catch (err) {
                log.warn({ err, memoryId: id }, 'structural-graph backfill: item failed')
            }
        }
        const edgesAfter = Number((await ds.query('SELECT count(*)::int AS c FROM "memory_edge" WHERE "projectId" = $1', [params.projectId]))[0].c)
        const remaining = Number((await ds.query(`SELECT count(*)::int AS c ${backlogSql}`, args))[0].c)
        return { processed: rows.length, edgesBefore, edgesAfter, remaining }
    },

    /**
     * Assemble memories for agent system prompt, pulling from all hierarchy levels.
     * Uses token budgeting to minimize context window usage.
     *
     * PATENT NOTE: "Multi-Layer Context Assembly for AI Agent System Prompts"
     * — assembles agent context by retrieving and prioritizing memories across
     * platform, project, agent, and user scopes with confidence-weighted
     * deduplication, producing a layered system prompt that gives agents
     * inherited institutional knowledge while staying within token budgets.
     */
    async getTopMemoriesForPrompt(params: {
        platformId: string
        projectId: string | null
        chatbotId?: string
        locationId?: string
        chatIdentityId?: string
        limit?: number
        tokenBudget?: number
        actor?: string
    }): Promise<string | null> {
        const { platformId, projectId, chatbotId, locationId, chatIdentityId, limit = 30, actor = 'system' } = params

        const locationChain = locationId ? await getLocationChain(locationId) : null

        const ds = databaseConnection()

        // Fetch from all applicable scopes in one query
        let sql = `
            SELECT "scope", "type", "category", "content", "confidence", "source", "importance"
            FROM "clawdbot_memory_item"
            WHERE "platformId" = $1
              AND "status" = 'confirmed'
              AND (
                  "scope" = 'platform'
        `
        const sqlParams: unknown[] = [platformId]
        let paramIdx = 2

        if (projectId) {
            sql += ` OR ("scope" IN ('project', 'agent', 'user', 'session') AND "projectId" = $${paramIdx})`
            sqlParams.push(projectId)
            paramIdx++
        }

        // Pull in LOCATION-scoped memories at this location and any ancestor.
        // Without locationChain we omit LOCATION memories entirely — callers
        // that don't care about location shouldn't see other locations' data.
        if (locationChain) {
            sql += ` OR ("scope" = 'location' AND "locationId" = ANY($${paramIdx}::text[]))`
            sqlParams.push(locationChain)
            paramIdx++
        }

        sql += ')'

        if (chatbotId) {
            sql += ` AND ("chatbotId" IS NULL OR "chatbotId" = $${paramIdx})`
            sqlParams.push(chatbotId)
            paramIdx++
        }

        if (chatIdentityId) {
            sql += ` AND ("chatIdentityId" IS NULL OR "chatIdentityId" = $${paramIdx})`
            sqlParams.push(chatIdentityId)
            paramIdx++
        }

        sql += `
            ORDER BY
                CASE "scope"
                    WHEN 'platform' THEN 1
                    WHEN 'project' THEN 2
                    WHEN 'location' THEN 3
                    WHEN 'agent' THEN 4
                    WHEN 'user' THEN 5
                    WHEN 'session' THEN 6
                END,
                "importance" DESC,
                "created" DESC
            LIMIT $${paramIdx}
        `
        sqlParams.push(limit)

        // Select id alongside the budget-relevant columns so we can bump
        // lastAccessedAt for memories that survive the budget filter.
        const augmentedSql = sql.replace(
            'SELECT "scope", "type", "category", "content", "confidence", "source", "importance"',
            'SELECT "id", "scope", "type", "category", "content", "confidence", "source", "importance"',
        )
        const memoriesWithIds = await ds.query(augmentedSql, sqlParams) as Array<MemoryEntry & { id: string }>

        if (memoriesWithIds.length === 0) return null

        bumpLastAccessed(memoriesWithIds.map((m) => m.id), log)
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'prompt',
            memoryIds: memoriesWithIds.map((m) => m.id),
            metadata: { locationId, chatbotId, chatIdentityId, tokenBudget: params.tokenBudget ?? 1500 },
        })

        // Use token-budgeted assembly to minimize context usage
        return assembleMemoryWithinBudget(memoriesWithIds, {
            totalBudget: params.tokenBudget ?? 1500,
        })
    },

    /**
     * WS2 — onboarding context inheritance. Assemble a briefing for a person
     * entity (a new hire) so their agent knows the company, team conventions,
     * and what the team is building WITHOUT the user explaining any of it.
     *
     * Two sources are unioned:
     *   1. The standard scope cascade (platform + project + location) — same as
     *      getTopMemoriesForPrompt, so the new hire sees org-wide and team-wide
     *      memory their project grants.
     *   2. ORG-attributed memory: items tagged `metadata.orgUnitId` for any org
     *      in the user's resolved upward chain (team → division → company).
     *
     * The org chain is resolved via the knowledge graph (`resolveOrgContext`),
     * which already enforces the (platformId, projectId) scope cascade on the
     * traversal — so org *membership* is itself the access grant, and we don't
     * re-filter org-attributed memory by project. Memory NOT reachable through
     * the user's own org chain stays invisible: inheritance flows along the
     * membership graph, never sideways to a peer department.
     */
    async assembleOnboardingContext(params: {
        platformId: string
        projectId: string | null
        userEntityId: string
        locationId?: string
        chatbotId?: string
        chatIdentityId?: string
        limit?: number
        tokenBudget?: number
        actor?: string
    }): Promise<{
            orgChain: Array<{ id: string, name: string }>
            orgUnitIds: string[]
            briefing: string | null
            memoryCount: number
        }> {
        const { platformId, projectId, chatbotId, locationId, chatIdentityId, limit = 30, actor = 'system' } = params

        const { orgChain, orgIds } = await memoryGraphService(log).resolveOrgContext({
            platformId,
            projectId,
            entityId: params.userEntityId,
        })

        const locationChain = locationId ? await getLocationChain(locationId) : null
        const ds = databaseConnection()

        let sql = `
            SELECT "id", "scope", "type", "category", "content", "confidence", "source", "importance"
            FROM "clawdbot_memory_item"
            WHERE "platformId" = $1
              AND "status" = 'confirmed'
              AND (
                  "scope" = 'platform'
        `
        const sqlParams: unknown[] = [platformId]
        let paramIdx = 2

        if (projectId) {
            sql += ` OR ("scope" IN ('project', 'agent', 'user', 'session') AND "projectId" = $${paramIdx})`
            sqlParams.push(projectId)
            paramIdx++
        }
        if (locationChain) {
            sql += ` OR ("scope" = 'location' AND "locationId" = ANY($${paramIdx}::text[]))`
            sqlParams.push(locationChain)
            paramIdx++
        }
        // Org-chain inheritance: membership is the grant, so these are matched
        // by orgUnitId alone (already platform-scoped by the outer WHERE).
        if (orgIds.length > 0) {
            sql += ` OR ("metadata"->>'orgUnitId' = ANY($${paramIdx}::text[]))`
            sqlParams.push(orgIds)
            paramIdx++
        }

        sql += ')'

        if (chatbotId) {
            sql += ` AND ("chatbotId" IS NULL OR "chatbotId" = $${paramIdx})`
            sqlParams.push(chatbotId)
            paramIdx++
        }
        if (chatIdentityId) {
            sql += ` AND ("chatIdentityId" IS NULL OR "chatIdentityId" = $${paramIdx})`
            sqlParams.push(chatIdentityId)
            paramIdx++
        }

        sql += `
            ORDER BY
                CASE "scope"
                    WHEN 'platform' THEN 1
                    WHEN 'project' THEN 2
                    WHEN 'location' THEN 3
                    WHEN 'agent' THEN 4
                    WHEN 'user' THEN 5
                    WHEN 'session' THEN 6
                END,
                "importance" DESC,
                "created" DESC
            LIMIT $${paramIdx}
        `
        sqlParams.push(limit)

        const memoriesWithIds = await ds.query(sql, sqlParams) as Array<MemoryEntry & { id: string }>

        const orgChainOut = orgChain.map((o) => ({ id: o.id, name: o.canonicalName }))
        if (memoriesWithIds.length === 0) {
            return { orgChain: orgChainOut, orgUnitIds: orgIds, briefing: null, memoryCount: 0 }
        }

        bumpLastAccessed(memoriesWithIds.map((m) => m.id), log)
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'prompt',
            memoryIds: memoriesWithIds.map((m) => m.id),
            metadata: { kind: 'onboarding', userEntityId: params.userEntityId, orgUnitIds: orgIds, tokenBudget: params.tokenBudget ?? 1500 },
        })

        const briefing = assembleMemoryWithinBudget(memoriesWithIds, {
            totalBudget: params.tokenBudget ?? 1500,
        })
        return { orgChain: orgChainOut, orgUnitIds: orgIds, briefing, memoryCount: memoriesWithIds.length }
    },

    /**
     * Archive every memory an automated sweep is allowed to retire.
     *
     * WHY THIS IS NOT A CRON
     *
     * It is operator-initiated, like `/induce-procedures`, and for the same
     * reason: an automation that quietly changes what retrieval can see is one
     * nobody watches. A sweep that runs on a timer produces a corpus that
     * shrinks for reasons no one remembers agreeing to, and the symptom — a
     * memory that stopped being retrieved — is invisible until somebody goes
     * looking for an answer they used to get.
     *
     * DRY RUN IS THE DEFAULT. The first thing anyone sensible does on a corpus
     * they have not swept before is ask what it WOULD touch, and the shape of
     * that answer (a few rows, or forty thousand) is the whole decision.
     *
     * Eligibility is decided by `shouldArchive`, not by this SQL — the WHERE
     * clause here is a cheap pre-filter and the policy is re-applied per row.
     * That is deliberate duplication: the SQL bounds how much we read, and the
     * predicate that actually decides is pure, testable, and readable in one
     * file. If they ever disagree, the pure one wins and the rows the SQL
     * over-fetched are simply skipped.
     */
    async archiveStale(params: {
        platformId: string
        projectId?: string | null
        brainId?: string
        dryRun?: boolean
        limit?: number
    }): Promise<{ dryRun: boolean, examined: number, archived: number, skipped: Record<string, number> }> {
        const { platformId, projectId, brainId } = params
        const dryRun = params.dryRun ?? true
        const limit = Math.max(1, Math.min(params.limit ?? 5000, 50_000))
        const ds = databaseConnection()

        const where: string[] = [
            '"platformId" = $1',
            '"archivedAt" IS NULL',
            '"pinned" = false',
            '"status" = \'confirmed\'',
        ]
        const sqlParams: unknown[] = [platformId]
        if (projectId !== undefined && projectId !== null) {
            sqlParams.push(projectId)
            where.push(`"projectId" = $${sqlParams.length}`)
        }
        if (brainId !== undefined) {
            sqlParams.push(brainId)
            where.push(`"brainId" = $${sqlParams.length}`)
        }
        // Cheap pre-filter on the older of the two age bars, so we never read
        // the whole active corpus to archive a handful of rows.
        where.push(`"learnedAt" < now() - interval '${ARCHIVE_LEARNED_DAYS} days'`)
        sqlParams.push(limit)

        const rows = await ds.query(
            `SELECT "id", "status", "learnedAt", "lastAccessedAt", "accessCount", "pinned", "archivedAt"
               FROM "clawdbot_memory_item"
              WHERE ${where.join(' AND ')}
              ORDER BY "lastAccessedAt" ASC
              LIMIT $${sqlParams.length}`,
            sqlParams,
        ) as Array<{
            id: string
            status: string
            learnedAt: string | null
            lastAccessedAt: string | null
            accessCount: number | null
            pinned: boolean
            archivedAt: string | null
        }>

        const nowMs = Date.now()
        const toArchive: string[] = []
        const skipped: Record<string, number> = {}
        for (const r of rows) {
            const verdict = shouldArchive(r, nowMs)
            if (verdict.archive) toArchive.push(r.id)
            else skipped[verdict.reason] = (skipped[verdict.reason] ?? 0) + 1
        }

        if (!dryRun && toArchive.length > 0) {
            await ds.query(
                `UPDATE "clawdbot_memory_item"
                    SET "archivedAt" = now(), "updated" = now()
                  WHERE "id" = ANY($1::text[]) AND "archivedAt" IS NULL`,
                [toArchive],
            )
        }

        log.info({ platformId, projectId, brainId, dryRun,
            examined: rows.length, archived: toArchive.length, skipped },
        'memory archive sweep')

        return { dryRun, examined: rows.length, archived: toArchive.length, skipped }
    },

    /**
     * Archive or restore one memory explicitly.
     *
     * Pin does NOT block this. Pin is a statement about what the usage numbers
     * are allowed to decide on their own, not a lock against a human who has
     * looked at the row and made a call.
     */
    async setArchived(params: {
        id: string
        platformId: string
        archived: boolean
    }): Promise<{ id: string, archivedAt: string | null }> {
        const ds = databaseConnection()
        const rows = await ds.query(
            `UPDATE "clawdbot_memory_item"
                SET "archivedAt" = ${params.archived ? 'now()' : 'NULL'}, "updated" = now()
              WHERE "id" = $1 AND "platformId" = $2
              RETURNING "id", "archivedAt"`,
            [params.id, params.platformId],
        ) as Array<{ id: string, archivedAt: string | null }>
        if (rows.length === 0) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'memory', entityId: params.id },
            })
        }
        return rows[0]
    },

    /**
     * Pin or unpin. Pinning exempts a memory from automated archival.
     *
     * The case this exists for is the memory that is important precisely
     * because it is rarely needed — a compliance rule, an incident
     * post-mortem, the procedure for a quarterly task. Usage counts are exactly
     * the wrong signal for those, and without an exemption the sweep is
     * guaranteed to come for them first.
     */
    async setPinned(params: {
        id: string
        platformId: string
        pinned: boolean
    }): Promise<{ id: string, pinned: boolean }> {
        const ds = databaseConnection()
        const rows = await ds.query(
            `UPDATE "clawdbot_memory_item"
                SET "pinned" = $3, "updated" = now()
              WHERE "id" = $1 AND "platformId" = $2
              RETURNING "id", "pinned"`,
            [params.id, params.platformId, params.pinned],
        ) as Array<{ id: string, pinned: boolean }>
        if (rows.length === 0) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'memory', entityId: params.id },
            })
        }
        return rows[0]
    },

    /**
     * Record feedback on a memory and auto-flag if negative pattern detected.
     *
     * PATENT NOTE: "Automated Memory Quality Scoring via Human Feedback Aggregation"
     * — aggregates per-response human ratings on agent memories and automatically
     * flags or degrades memories that accumulate negative feedback, creating a
     * self-correcting knowledge base without requiring explicit admin intervention.
     */
    async addFeedback(params: {
        memoryId: string
        responseId?: string
        rating: MemoryFeedbackRating
        comment?: string
        userId: string
    }): Promise<void> {
        const { memoryId, responseId, rating, comment, userId } = params

        const id = apId()
        await feedbackRepo().save({
            id,
            memoryId,
            responseId: responseId ?? null,
            rating,
            comment: comment ?? null,
            createdByUserId: userId,
        })

        // Both directions are counted. The negative counter has always been
        // maintained here; the positive one is new, and without it the trust
        // curve in the retrieval scorer could only ever move downward — an
        // upvote would be indistinguishable from silence.
        const ds = databaseConnection()
        const column = rating === MemoryFeedbackRating.NEGATIVE
            ? 'negativeRatingCount'
            : 'positiveRatingCount'
        await ds.query(
            `UPDATE "clawdbot_memory_item"
             SET "${column}" = "${column}" + 1, "updated" = now()
             WHERE "id" = $1`,
            [memoryId],
        )

        if (rating === MemoryFeedbackRating.NEGATIVE) {
            // Check if threshold reached for auto-flagging.
            //
            // This log line used to be the ENTIRE consequence of a downvote:
            // the counter went up, the threshold was checked, a line was
            // written, and retrieval returned the memory at exactly the same
            // rank as before. The demotion now happens in computeMemoryScore
            // via computeTrust — three downvotes take trust from 0.5 to 0.2,
            // which is a real drop in the final score rather than a note in a
            // log nobody reads. The log stays because the threshold is still
            // the point at which a human should look at the row.
            const memory = await memoryRepo().findOneBy({ id: memoryId })
            if (memory && memory.negativeRatingCount >= 3 && memory.status === MemoryStatus.CONFIRMED) {
                log.info({ memoryId, negativeCount: memory.negativeRatingCount },
                    'Memory auto-flagged for review due to negative feedback threshold')
            }
        }
    },

    /**
     * List feedback for a specific memory.
     */
    async listFeedback(params: {
        memoryId: string
        limit?: number
    }) {
        return feedbackRepo().find({
            where: { memoryId: params.memoryId },
            order: { created: 'DESC' },
            take: params.limit ?? 50,
        })
    },

    /**
     * Get memory statistics for admin dashboard.
     */
    async getStats(params: {
        platformId: string
        projectId?: string
    }): Promise<{
            total: number
            byScope: Record<string, number>
            byStatus: Record<string, number>
            pendingReview: number
            flagged: number
            // Vector index coverage — how much of the corpus is semantically
            // indexed (embedding populated). Surfaces backfill progress.
            withEmbedding: number
            withoutEmbedding: number
            // Persisted behavior_pattern items (the lattice/prediction output).
            patternCount: number
        }> {
        const ds = databaseConnection()
        const { platformId, projectId } = params

        let whereClause = '"platformId" = $1'
        const sqlParams: unknown[] = [platformId]
        if (projectId) {
            whereClause += ' AND "projectId" = $2'
            sqlParams.push(projectId)
        }

        const [totalResult, scopeResult, statusResult, pendingResult, flaggedResult, embeddedResult, patternResult] = await Promise.all([
            ds.query(`SELECT COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause}`, sqlParams),
            ds.query(`SELECT "scope", COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} GROUP BY "scope"`, sqlParams),
            ds.query(`SELECT "status", COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} GROUP BY "status"`, sqlParams),
            ds.query(`SELECT COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} AND "status" = 'pending'`, sqlParams),
            ds.query(`SELECT COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} AND "negativeRatingCount" >= 3`, sqlParams),
            ds.query(`SELECT COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} AND "embedding" IS NOT NULL`, sqlParams),
            ds.query(`SELECT COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} AND "type" = 'behavior_pattern'`, sqlParams),
        ])

        const byScope: Record<string, number> = {}
        for (const row of scopeResult) byScope[row.scope] = parseInt(row.count, 10)

        const byStatus: Record<string, number> = {}
        for (const row of statusResult) byStatus[row.status] = parseInt(row.count, 10)

        const total = parseInt(totalResult[0]?.count ?? '0', 10)
        const withEmbedding = parseInt(embeddedResult[0]?.count ?? '0', 10)

        return {
            total,
            byScope,
            byStatus,
            pendingReview: parseInt(pendingResult[0]?.count ?? '0', 10),
            flagged: parseInt(flaggedResult[0]?.count ?? '0', 10),
            withEmbedding,
            withoutEmbedding: Math.max(0, total - withEmbedding),
            patternCount: parseInt(patternResult[0]?.count ?? '0', 10),
        }
    },

    /**
     * Coverage figures for a Brain Card (§13.3), computed from a project's own
     * memory. Mirrors the shape seed-brain.ts writes — subjects / facts /
     * reasoning{procedures,checklists,decompositions,total} — so a brain created
     * over MCP advertises exactly what a seeded one does. `facts` counts
     * retrievable FACT items; the reasoning bucket counts the induced
     * procedure/checklist/decomposition layer that makes a brain worth more than
     * a plain dataset; `subjects` is the distinct (kind, externalId) count.
     * Rejected items are excluded, matching getSubjectInsights.
     */
    async computeBrainCoverage(params: {
        platformId: string
        projectId: string
    }): Promise<{
            subjects: number
            facts: number
            reasoning: { procedures: number, checklists: number, decompositions: number, total: number }
        }> {
        const ds = databaseConnection()
        const isPg = (ds.options.type as string) === 'postgres'
        const { platformId, projectId } = params

        const whereClause = '"platformId" = $1 AND "projectId" = $2 AND "status" <> \'rejected\''
        const sqlParams: unknown[] = [platformId, projectId]

        // Distinct subject = (kind, externalId), collapsed to one key so the
        // COUNT(DISTINCT …) is portable across Postgres and SQLite/pglite. Same
        // expressions as getSubjectInsights, so the count agrees with the dashboard.
        const kindExpr = isPg
            ? 'COALESCE("metadata"->\'subject\'->>\'kind\', CASE WHEN "chatIdentityId" IS NOT NULL THEN \'contact\' ELSE \'system\' END)'
            : 'COALESCE(json_extract("metadata", \'$.subject.kind\'), CASE WHEN "chatIdentityId" IS NOT NULL THEN \'contact\' ELSE \'system\' END)'
        const idExpr = isPg
            ? 'COALESCE("metadata"->\'subject\'->>\'externalId\', "chatIdentityId", \'project\')'
            : 'COALESCE(json_extract("metadata", \'$.subject.externalId\'), "chatIdentityId", \'project\')'

        const [typeRows, subjectResult] = await Promise.all([
            ds.query(`SELECT "type", COUNT(*) as count FROM "clawdbot_memory_item" WHERE ${whereClause} GROUP BY "type"`, sqlParams),
            ds.query(`SELECT COUNT(DISTINCT ${kindExpr} || '|' || ${idExpr}) as count FROM "clawdbot_memory_item" WHERE ${whereClause}`, sqlParams),
        ])

        const countByType: Record<string, number> = {}
        for (const row of typeRows) countByType[row.type] = parseInt(row.count, 10)

        const procedures = countByType[MemoryItemType.PROCEDURE] ?? 0
        const checklists = countByType[MemoryItemType.CHECKLIST] ?? 0
        const decompositions = countByType[MemoryItemType.DECOMPOSITION] ?? 0

        return {
            subjects: parseInt(subjectResult[0]?.count ?? '0', 10),
            facts: countByType[MemoryItemType.FACT] ?? 0,
            reasoning: {
                procedures,
                checklists,
                decompositions,
                total: procedures + checklists + decompositions,
            },
        }
    },

    /**
     * Count memory items grouped by platform, across ALL platforms — one
     * grouped query, not a per-platform fan-out. Powers the super-admin
     * console's memory-object-per-organization column.
     */
    async countByPlatform(): Promise<Record<string, number>> {
        const ds = databaseConnection()
        const rows = await ds.query(
            'SELECT "platformId", COUNT(*) as count FROM "clawdbot_memory_item" WHERE "platformId" IS NOT NULL GROUP BY "platformId"',
        )
        const out: Record<string, number> = {}
        for (const row of rows) out[row.platformId] = parseInt(row.count, 10)
        return out
    },

    /**
     * Count memory items grouped by project, for the given project ids (one
     * grouped query). Powers the platform-detail per-project breakdown. Empty
     * input → empty map.
     */
    async countByProjectIds(projectIds: string[]): Promise<Record<string, number>> {
        if (projectIds.length === 0) return {}
        const ds = databaseConnection()
        const rows = await ds.query(
            'SELECT "projectId", COUNT(*) as count FROM "clawdbot_memory_item" WHERE "projectId" = ANY($1) GROUP BY "projectId"',
            [projectIds],
        )
        const out: Record<string, number> = {}
        for (const row of rows) out[row.projectId] = parseInt(row.count, 10)
        return out
    },

    /**
     * Dashboard "Insights" — recency / silence / importance per SUBJECT,
     * aggregated across the ENTIRE corpus server-side (the old dashboard
     * derived these client-side from only the first ~200 memories, so it
     * missed everything beyond that window). Subject-kind-agnostic: groups on
     * metadata.subject {kind, externalId} for any kind (contact, patient,
     * account, merchant, …), falling back to chatIdentityId (contact) or a
     * synthetic "system" subject for un-attributed memories.
     */
    async getSubjectInsights(params: {
        platformId: string
        projectId?: string
    }): Promise<{
            totalSubjects: number
            recentlyActive: { count: number, subjects: SubjectInsightRow[] }
            goingQuiet: { count: number, subjects: SubjectInsightRow[] }
            highImportance: { subjects: SubjectInsightRow[] }
        }> {
        const ds = databaseConnection()
        const { platformId, projectId } = params
        const isPg = (ds.options.type as string) === 'postgres'

        let whereClause = '"platformId" = $1 AND "status" <> \'rejected\''
        const sqlParams: unknown[] = [platformId]
        if (projectId) {
            whereClause += ' AND "projectId" = $2'
            sqlParams.push(projectId)
        }

        const kindExpr = isPg
            ? 'COALESCE("metadata"->\'subject\'->>\'kind\', CASE WHEN "chatIdentityId" IS NOT NULL THEN \'contact\' ELSE \'system\' END)'
            : 'COALESCE(json_extract("metadata", \'$.subject.kind\'), CASE WHEN "chatIdentityId" IS NOT NULL THEN \'contact\' ELSE \'system\' END)'
        const idExpr = isPg
            ? 'COALESCE("metadata"->\'subject\'->>\'externalId\', "chatIdentityId", \'project\')'
            : 'COALESCE(json_extract("metadata", \'$.subject.externalId\'), "chatIdentityId", \'project\')'

        const rows: Array<{
            kind: string
            external_id: string
            memory_count: string
            last_seen: string
            avg_importance: string
        }> = await ds.query(
            `SELECT ${kindExpr} AS kind,
                    ${idExpr} AS external_id,
                    COUNT(*) AS memory_count,
                    MAX("created") AS last_seen,
                    AVG("importance") AS avg_importance
             FROM "clawdbot_memory_item"
             WHERE ${whereClause}
             GROUP BY 1, 2`,
            sqlParams,
        )

        const subjects: SubjectInsightRow[] = rows.map((r) => ({
            kind: r.kind,
            externalId: r.external_id,
            memoryCount: parseInt(r.memory_count, 10),
            lastSeen: new Date(r.last_seen).toISOString(),
            avgImportance: Number(r.avg_importance),
        }))

        const now = Date.now()
        const FRESH_MS = 7 * 24 * 60 * 60 * 1000
        const STALE_MS = 14 * 24 * 60 * 60 * 1000

        const recentlyActive = subjects
            .filter((s) => now - Date.parse(s.lastSeen) < FRESH_MS)
            .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen))
        const goingQuiet = subjects
            .filter((s) => now - Date.parse(s.lastSeen) > STALE_MS)
            .sort((a, b) => Date.parse(a.lastSeen) - Date.parse(b.lastSeen))
        const highImportance = [...subjects].sort((a, b) => b.avgImportance - a.avgImportance)

        return {
            totalSubjects: subjects.length,
            recentlyActive: { count: recentlyActive.length, subjects: recentlyActive.slice(0, 10) },
            goingQuiet: { count: goingQuiet.length, subjects: goingQuiet.slice(0, 10) },
            highImportance: { subjects: highImportance.slice(0, 5) },
        }
    },

    /**
     * Find memories that potentially conflict with new content.
     * Used during extraction to detect supersession candidates.
     *
     * `brainId` scopes conflict detection to a single brain so a new fact for
     * one brain can never supersede another brain's memory. Omit it (the
     * project-wide default) only for untagged working memory.
     */
    async findConflicts(params: {
        platformId: string
        projectId: string | null
        content: string
        chatbotId?: string
        brainId?: string | null
        limit?: number
    }): Promise<MemorySearchResult[]> {
        return agentMemoryService(log).search({
            platformId: params.platformId,
            projectId: params.projectId,
            query: params.content,
            chatbotId: params.chatbotId,
            brainId: params.brainId,
            limit: params.limit ?? 5,
        })
    },
})

// ─── Helpers ─────────────────────────────────────────────────────────

// Query-embedding cache. The embed call (a network round-trip to the bge box or
// OpenAI) is the dominant cost on the search hot path — the SAME query text
// re-embeds on every request, uncached, with a 10s timeout on a cold box. This
// in-process LRU makes a repeated/popular query pay 0 after the first hit; a
// process restart just re-warms. Keyed by (platformId, text) — the embedding is
// deterministic for a given platform's configured embedder. Entries are ~4KB
// (1024 floats), so the cap is a few MB.
const EMBED_CACHE_MAX = 2000
const queryEmbedCache = new Map<string, number[]>()

function queryEmbedCacheGet(key: string): number[] | undefined {
    const v = queryEmbedCache.get(key)
    if (v !== undefined) {
        // LRU touch: re-insert so it's the most-recently-used.
        queryEmbedCache.delete(key)
        queryEmbedCache.set(key, v)
    }
    return v
}

function queryEmbedCacheSet(key: string, value: number[]): void {
    queryEmbedCache.set(key, value)
    if (queryEmbedCache.size > EMBED_CACHE_MAX) {
        const oldest = queryEmbedCache.keys().next().value // insertion order = LRU
        if (oldest !== undefined) queryEmbedCache.delete(oldest)
    }
}

async function generateEmbeddingForText(
    platformId: string,
    text: string,
    log: FastifyBaseLogger,
): Promise<number[] | null> {
    // U+0000 delimiter: it cannot occur in a platform id or in memory text, so
    // no two distinct (platformId, text) pairs can collide on one cache key.
    // Written as an ESCAPE, never as a literal byte — a raw NUL makes git and
    // grep classify this file as BINARY, so `git diff` on the most important
    // file in the retrieval path renders unreviewable and plain `grep` silently
    // matches nothing. That cost real time twice while chasing changes that
    // were present all along.
    const cacheKey = `${platformId}\u0000${text}`
    const cached = queryEmbedCacheGet(cacheKey)
    if (cached) return cached
    try {
        // Prefer the dedicated bge-large embed-server when configured
        // (AP_MEMORY_EMBED_URL). This is the SAME box the Rust engine writes
        // stored vectors with, so query/edit embeddings land in the identical
        // 1024-dim space. Without it, the pgvector `embedding <=> query`
        // comparison either dimension-mismatches (a 1536-dim OpenAI model vs
        // the 1024-dim column) or, with no provider configured, returns null
        // and semantic search silently degrades to keyword-only.
        const boxUrl = process.env.AP_MEMORY_EMBED_URL
        if (boxUrl) {
            const v = await embedViaRemoteBox(boxUrl, text, log)
            if (v) {
                queryEmbedCacheSet(cacheKey, v); return v 
            }
            // fall through to provider-based embedding on box failure
        }

        const providers = await aiProviderService(log).listProviders(platformId)
        const embeddingProvider = providers.find((p) =>
            p.config && typeof p.config === 'object' && 'embeddingModel' in (p.config as Record<string, unknown>),
        )

        if (!embeddingProvider) {
            try {
                const [embedding] = await embeddingService(log).generateEmbeddings({
                    platformId,
                    provider: 'openai' as AIProviderName,
                    model: 'text-embedding-3-small',
                    texts: [text],
                })
                if (embedding) queryEmbedCacheSet(cacheKey, embedding)
                return embedding
            }
            catch {
                log.debug('No embedding provider available for memory')
                return null
            }
        }

        const config = embeddingProvider.config as Record<string, unknown>
        const [embedding] = await embeddingService(log).generateEmbeddings({
            platformId,
            provider: embeddingProvider.provider as AIProviderName,
            model: (config.embeddingModel as string) ?? 'text-embedding-3-small',
            texts: [text],
        })
        if (embedding) queryEmbedCacheSet(cacheKey, embedding)
        return embedding
    }
    catch (err) {
        log.warn({ err }, 'Failed to generate embedding for memory item')
        return null
    }
}

/**
 * Embed a single string via the dedicated bge-large embed-server
 * (POST {url}/embed {texts:[...]} -> {model, dim, vectors:[[...]]}). This is
 * the same service the Rust engine uses to write stored vectors, so query and
 * edit embeddings stay in the identical space. Best-effort: returns null on
 * any failure so callers fall back gracefully.
 */
/**
 * Exported so other write paths embed into the SAME space as stored memories.
 *
 * Not a convenience: the memory column is vector(1024) filled by the bge box at
 * AP_MEMORY_EMBED_URL, while the generic provider path returns 1536-dim
 * OpenAI vectors. A caller that reaches for embeddingService instead gets
 * either ENTITY_NOT_FOUND (no provider configured) or vectors that cannot be
 * compared against the corpus. The doc2query backfill hit both.
 */
export async function embedManyViaRemoteBox(
    url: string,
    texts: string[],
    log: FastifyBaseLogger,
): Promise<Array<number[] | null>> {
    // The embed box has always accepted a LIST — `{ texts: [...] }` returning
    // `vectors` — and the single-item path just sends one and reads vectors[0].
    // One round trip per memory is why ingest measured 383ms/write (~2.6/sec):
    // almost all of it is per-request overhead, not GPU time. A GPU wants a
    // batch; we were feeding it one row at a time.
    if (texts.length === 0) return []

    // TEI (HuggingFace text-embeddings-inference) speaks a different shape from
    // our own embed box: `{ inputs: [...] }` in, a bare array of vectors out,
    // versus `{ texts: [...] }` in and `{ vectors: [...] }` out. Same model
    // either way (bge-large-en-v1.5, 1024-dim), so the vectors are comparable —
    // measured cosine 0.999993 on identical text, the delta being fp16 vs fp32.
    //
    // Worth the branch: the CPU box embeds a 50-text batch in 99s; TEI on the T4
    // does the same batch in 0.14s. That is the whole ingest bottleneck.
    const tei = (process.env.AP_MEMORY_EMBED_API ?? '').toLowerCase() === 'tei'

    // TEI advertises max_client_batch_size (256 by default) and rejects more.
    // Chunk before sending rather than discovering it as a 413.
    const maxBatch = Number(process.env.AP_MEMORY_EMBED_MAX_BATCH ?? (tei ? 256 : 500))
    if (texts.length > maxBatch) {
        const out: Array<number[] | null> = []
        for (let i = 0; i < texts.length; i += maxBatch) {
            out.push(...await embedManyViaRemoteBox(url, texts.slice(i, i + maxBatch), log))
        }
        return out
    }

    try {
        const base = url.replace(/\/+$/, '')
        const resp = await axios.post(
            `${base}/embed`,
            tei ? { inputs: texts } : { texts },
            {
                // Scales with batch size, unlike the 10s single-item timeout.
                timeout: Math.max(60000, texts.length * 400),
                headers: { 'content-type': 'application/json' },
                httpAgent: embedHttpAgent,
                httpsAgent: embedHttpsAgent,
            },
        )
        const vectors = Array.isArray(resp.data) ? resp.data : resp.data?.vectors
        if (!Array.isArray(vectors) || vectors.length !== texts.length) {
            log.warn({ url: base, got: Array.isArray(vectors) ? vectors.length : null, want: texts.length },
                'embed-server returned the wrong number of vectors')
            return splitAndEmbed(url, texts, log)
        }
        return vectors.map((v: unknown) => (Array.isArray(v) && v.length > 0 ? v as number[] : null))
    }
    catch (err) {
        log.warn({ err: err instanceof Error ? err.message : String(err), n: texts.length },
            'batch embed failed — splitting')
        return splitAndEmbed(url, texts, log)
    }
}

/**
 * Retry a failed batch as two halves.
 *
 * The embed box is one box. Ten concurrent importers sending 50 texts each put
 * 500 in flight and every request times out together — so the first response to
 * a timeout should be to ask for LESS, not to give up. Halving recursively both
 * relieves the box and isolates a genuinely bad single text instead of letting
 * it null out its 49 neighbours.
 *
 * Bottoms out at one text: below that there is nothing left to split, and a
 * single failure is a real failure.
 */
async function splitAndEmbed(
    url: string,
    texts: string[],
    log: FastifyBaseLogger,
): Promise<Array<number[] | null>> {
    if (texts.length <= 1) {
        return texts.map(() => null)
    }
    const mid = Math.ceil(texts.length / 2)
    const [a, b] = await Promise.all([
        embedManyViaRemoteBox(url, texts.slice(0, mid), log),
        embedManyViaRemoteBox(url, texts.slice(mid), log),
    ])
    return [...a, ...b]
}

/**
 * Embed a single text — the query path.
 *
 * Delegates to the batch helper rather than re-implementing the request. There
 * were three copies of the wire protocol in this file; when the embed backend
 * moved to TEI, only one of them was taught the new shape. The other two kept
 * sending `{texts: [...]}`, got nothing back, and search fell through to
 * `fallbackTextSearch` — keyword-only retrieval, reported as a normal result
 * with a plausible similarity score. Nothing errored and nothing looked wrong.
 *
 * One implementation means a backend swap cannot half-apply again. The batch
 * helper carries the connection reuse this path needs: Node's default agent
 * does not keep-alive, so every search paid a fresh handshake to embed its query
 * against a service in the same cluster.
 */
async function embedViaRemoteBox(
    url: string,
    text: string,
    log: FastifyBaseLogger,
): Promise<number[] | null> {
    const [vec] = await embedManyViaRemoteBox(url, [text], log)
    if (vec && vec.length > 0) return vec
    log.warn({ url }, 'embed-server returned no vector')
    return null
}

async function fallbackTextSearch(params: {
    projectId: string | null
    platformId: string
    query: string
    chatbotId?: string
    locationId?: string
    scope?: MemoryScope
    statusFilter: string
    limit: number
    offset?: number
    asOf?: string
    log: FastifyBaseLogger
    actor: string
    brainId?: string | null
}): Promise<MemorySearchResult[]> {
    const offset = params.offset ?? 0
    const where: Record<string, unknown> = { platformId: params.platformId }
    // Mirror the SQL-path behavior: when asOf is set, allow superseded
    // memories so time-travel queries can surface them (their bi-temporal
    // validity is filtered below in JS).
    if (!params.asOf) {
        where.status = params.statusFilter
    }
    if (params.projectId) where.projectId = params.projectId
    if (params.chatbotId) where.chatbotId = params.chatbotId
    if (params.scope) where.scope = params.scope
    // Brain isolation (strict): brain-tagged rows only, excludes untagged memory.
    if (params.brainId) where.brainId = params.brainId

    const items = await memoryRepo().find({
        where,
        order: { importance: 'DESC', created: 'DESC' },
        // Widen by the offset — like search(), scoring happens after the fetch,
        // so the page can only be sliced out of a fully-ranked candidate pool.
        take: (params.limit + offset) * SCORE_OVERFETCH_MULTIPLIER,
    })

    // Apply location-chain filter in JS (this fallback path runs without
    // embeddings and is rare — the SQL chain walk in search() is the hot path).
    const locationChain = params.locationId ? await getLocationChain(params.locationId) : null
    const chainSet = locationChain ? new Set(locationChain) : null
    const asOfMs = params.asOf ? new Date(params.asOf).getTime() : null

    const nowMs = Date.now()
    const queryWords = params.query.toLowerCase().split(/\s+/)
    const scored = items
        .filter((item) => {
            // LOCATION-scoped memories outside the chain are filtered out;
            // other scopes pass through regardless of locationId.
            if (chainSet && item.scope === MemoryScope.LOCATION) {
                if (item.locationId == null || !chainSet.has(item.locationId)) return false
            }
            // Bi-temporal as-of filter — same semantics as search(): only
            // include memories that were known AND valid at the timestamp.
            if (asOfMs != null) {
                const learnedAt = item.learnedAt ? new Date(item.learnedAt).getTime() : 0
                const validFrom = item.validFrom ? new Date(item.validFrom).getTime() : 0
                const validTo = item.validTo ? new Date(item.validTo).getTime() : null
                if (learnedAt > asOfMs) return false
                if (validFrom > asOfMs) return false
                if (validTo != null && validTo <= asOfMs) return false
            }
            return true
        })
        .map((item) => {
            const content = item.content.toLowerCase()
            const matches = queryWords.filter((w) => content.includes(w)).length
            const similarity = matches / queryWords.length
            const meta = item.metadata as { contactId?: unknown } | null | undefined
            const subjectContactId = meta && typeof meta === 'object' && typeof meta.contactId === 'string'
                ? meta.contactId
                : null
            const result = {
                id: item.id,
                chatbotId: item.chatbotId,
                locationId: item.locationId,
                type: item.type,
                content: item.content,
                category: item.category,
                importance: item.importance,
                source: item.source,
                chatIdentityId: item.chatIdentityId,
                scope: item.scope,
                status: item.status,
                confidence: item.confidence,
                similarity,
                score: 0,
                subjectContactId,
                validFrom: item.validFrom ?? null,
                validTo: item.validTo ?? null,
                learnedAt: item.learnedAt ?? null,
            }
            result.score = computeMemoryScore(
                {
                    scope: item.scope,
                    importance: item.importance,
                    similarity,
                    learnedAt: item.learnedAt ?? null,
                    lastAccessedAt: item.lastAccessedAt ?? null,
                    accessCount: item.accessCount ?? null,
                },
                nowMs,
            )
            return result
        })
        .filter((item) => item.similarity > 0)
        .sort((a, b) => b.score - a.score)
        .slice(offset, offset + params.limit)

    bumpLastAccessed(scored.map((s) => s.id), params.log)

    memoryAuditService(params.log).record({
        platformId: params.platformId,
        projectId: params.projectId,
        actor: params.actor,
        eventType: 'search',
        query: params.query,
        scope: params.scope ?? null,
        memoryIds: scored.map((s) => s.id),
        metadata: { fallback: true, locationId: params.locationId, chatbotId: params.chatbotId, asOf: params.asOf },
    })

    return scored as MemorySearchResult[]
}
