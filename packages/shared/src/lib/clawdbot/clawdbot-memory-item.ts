import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { MAX_REWRITE_CHARS } from './query-rewrite'

// ─── Enums ───────────────────────────────────────────────────────────

export enum MemoryItemType {
    FACT = 'fact',
    PREFERENCE = 'preference',
    EVENT = 'event',
    INSIGHT = 'insight',
    OBSERVATION = 'observation',
    RULE = 'rule',
    CORRECTION = 'correction',
    SUMMARY = 'summary',
    /**
     * A reusable *procedure* — how a job/task is done here: goal, when to use
     * it, ordered steps, and known failure modes. Retrieved and injected as an
     * explicit how-to exemplar (not a fact), so a cheaper model reasons better
     * on-domain. Structured shape lives on `metadata` (ProceduralMemoryMetadata);
     * `content` holds the rendered, directly-injectable text. See procedural-memory.
     */
    PROCEDURE = 'procedure',
    /**
     * A *negative example* — an approach tried here that didn't work, why, and
     * (when known) what did. The counterpart to PROCEDURE: a procedure supplies
     * the approach, a failure prunes the search tree so the model doesn't
     * re-walk a dead end this team already walked. Memory is otherwise almost
     * entirely positive examples. Shape: FailureMemoryMetadata; `content` holds
     * the rendered text. See failure-memory.
     */
    FAILURE = 'failure',
    /**
     * A *verification checklist* — a memory-supplied critic. Retrieved for a
     * class of task and injected as explicit checks to verify output against
     * before it ships; doubles as a guardrail surface. Shape:
     * ChecklistMemoryMetadata; `content` holds the rendered text. See
     * checklist-memory.
     */
    CHECKLIST = 'checklist',
    /**
     * A *decomposition template* — the reasoning scaffold. Splits a class of
     * question into the sub-problems to resolve first, then synthesize. The
     * scaffold sibling of PROCEDURE/CHECKLIST: small models most often miss
     * multi-step questions by never decomposing. Shape:
     * DecompositionMemoryMetadata; `content` holds the rendered text. See
     * decomposition-memory.
     */
    DECOMPOSITION = 'decomposition',
    // Lattice pattern-intelligence records. Stored as memory items so
    // they inherit scope hierarchy, bi-temporal validity, hybrid search,
    // and provenance. Pattern-specific shape lives on `metadata` —
    // see BehaviorPatternMetadata in lib/lattice/.
    BEHAVIOR_PATTERN = 'behavior_pattern',
    /**
     * Subject-level consent / opt-out record. Storage shape: scope=project,
     * status=confirmed, metadata.subject (kind/externalId), metadata.optedOut,
     * metadata.optedOutAt, metadata.reason. Foundation of the GDPR Art. 22 /
     * EU AI Act compliance layer — mining and recall must check for an active
     * consent record before processing the subject.
     */
    CONSENT = 'consent',
    /**
     * A *derived idea / intent* — an aspirational or proposed future action the
     * user voiced but hasn't decided on ("we should have X", "it'd be nice if Y",
     * "someday", "TODO", "we might want to…"). Extraction tags these separately
     * from facts so they can live in an Ideas backlog the user promotes or
     * dismisses, rather than polluting durable knowledge. A wish, not a truth.
     * See idea-derivation-memory-lane. Storage: scope=project, content holds the
     * idea text; metadata may carry the triggering phrase.
     */
    IDEA = 'idea',
    /**
     * A *reasoning trace* — how one task was actually worked through: the
     * question, the ordered steps with the tool used at each, the answer, and
     * whether anything checked it. The raw material PROCEDURE is induced from:
     * enough traces of the same shape cluster into a reusable method.
     *
     * The engine has written these since RecordTrace shipped; this enum did not
     * name them, so the type filter could not offer them and the corpus that
     * everything in the reasoning layer is derived from was invisible in the
     * console. Shape: ReasoningTraceMetadata; `content` holds the rendered text.
     * See reasoning-trace.
     *
     * `metadata.verified` is a TRI-STATE and only `true` is inducible — see the
     * note on ReasoningTraceMetadata for why that must never be defaulted.
     */
    REASONING_TRACE = 'reasoning_trace',
}

export enum MemoryItemSource {
    EXTRACTION = 'extraction',
    OBSERVATIONAL = 'observational',
    SESSION_MEMORY = 'session-memory',
    MANUAL = 'manual',
    DESKTOP_RUNNER = 'desktop_runner',
    USER_STATED = 'user_stated',
    INFERRED = 'inferred',
    CORRECTED = 'corrected',
    ADMIN_CREATED = 'admin_created',
}

export enum MemoryScope {
    PLATFORM = 'platform',
    PROJECT = 'project',
    LOCATION = 'location',
    AGENT = 'agent',
    USER = 'user',
    SESSION = 'session',
}

export enum MemoryStatus {
    PENDING = 'pending',
    CONFIRMED = 'confirmed',
    SUPERSEDED = 'superseded',
    REJECTED = 'rejected',
}

export enum MemoryImpact {
    HIGH = 'high',
    LOW = 'low',
}

/**
 * Why a memory landed in the steward adjudication queue. A single memory can
 * satisfy more than one; the queue reports the highest-priority reason
 * (induced_procedure > pending > flagged > low_confidence > stale). Brain/scope
 * conflicts are added once brain ingestion tags a memory's source tier.
 */
export enum MemoryReviewReason {
    /**
     * An INDUCED PROCEDURE awaiting confirmation — reasoning distilled from
     * verified traces into a reusable method.
     *
     * Split out from PENDING because it is a different review job. A pending
     * fact asks "is this true?"; a pending procedure asks "is this how we
     * actually do this, and should a model be told to follow it?" — a heavier
     * question, on a row whose metadata carries the evidence needed to answer
     * it (`support`, `consistency`, `inducedFrom`, `inductionPrompt`).
     * Confirming one makes it matchable and injectable as proven method, so a
     * steward should never be shown it in the same undifferentiated pile as an
     * uncertain extraction.
     */
    INDUCED_PROCEDURE = 'induced_procedure',
    /** Awaiting first confirmation (status = pending). */
    PENDING = 'pending',
    /** Flagged by repeated negative feedback. */
    FLAGGED = 'flagged',
    /** Auto-extracted and never human-confirmed, with low confidence. */
    LOW_CONFIDENCE = 'low_confidence',
    /** Old and not recalled for a long time — a decay/forget candidate. */
    STALE = 'stale',
}

export enum MemoryFeedbackRating {
    POSITIVE = 'positive',
    NEGATIVE = 'negative',
}

// ─── Memory Item ─────────────────────────────────────────────────────

export const ClawdbotMemoryItem = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: Nullable(Type.String()),
    // Divides a published brain's content from ordinary working memory.
    // null = ordinary project memory; set = belongs to that brain. Under the
    // current project=brain model this equals the project's single brain; the
    // key future-proofs brain subsets + multiple brains per project.
    brainId: Nullable(Type.String()),
    // Row-level read access. NULL/absent means unrestricted — readable by
    // anyone who can read the project — which is what every row written before
    // this existed carries. See `memory-audience.ts` on the server for the
    // predicate and why that default is the safe one.
    audience: Type.Optional(Nullable(Type.Array(Type.String()))),
    locationId: Nullable(Type.String()),
    chatbotId: Nullable(Type.String()),
    type: Type.Enum(MemoryItemType),
    content: Type.String(),
    category: Nullable(Type.String()),
    importance: Type.Number(),
    source: Nullable(Type.String()),
    sessionKey: Nullable(Type.String()),
    chatIdentityId: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
    // New hierarchical fields
    scope: Type.Enum(MemoryScope),
    status: Type.Enum(MemoryStatus),
    confidence: Type.Number(),
    impact: Nullable(Type.String()),
    supersededById: Nullable(Type.String()),
    confirmedByUserId: Nullable(Type.String()),
    confirmedAt: Nullable(Type.String()),
    // Human feedback counters. Both feed `computeTrust` in the retrieval
    // scorer, which folds a bounded multiplicative trust term into the final
    // score. Asymmetric by design: a downvote moves trust twice as far as an
    // upvote, because a memory a human called wrong is a stronger signal than
    // one they called fine. A row nobody has rated sits at trust 0.5, whose
    // multiplier is exactly 1.0 — so this term is inert on an unrated corpus.
    negativeRatingCount: Type.Number(),
    positiveRatingCount: Type.Number(),
    // Bi-temporal: validFrom/validTo describe when the fact was true
    // in the world; learnedAt describes when the agent recorded it.
    validFrom: Type.String(),
    validTo: Nullable(Type.String()),
    learnedAt: Type.String(),
    // lastAccessedAt: bumped on every retrieval (search, list, prompt
    // assembly). Powers the recency component of the unified scorer
    // and the forgetting-curve decay.
    lastAccessedAt: Type.String(),
    // LIFECYCLE. archivedAt null = active; set = retired from retrieval but
    // fully recoverable. Deliberately NOT a MemoryStatus value: archival is
    // orthogonal to confirmation (a memory can be confirmed AND archived), and
    // MemoryStatus crosses into the engine proto, the UI and the SDKs, where
    // `statusToProto` would silently map an unrecognised value to CONFIRMED.
    archivedAt: Nullable(Type.String()),
    // pinned exempts a memory from AUTOMATED archival only. A human can still
    // archive a pinned memory by hand — pin is a statement about what the
    // usage numbers are allowed to decide, not a lock.
    pinned: Type.Boolean(),
    // accessCount: incremented alongside lastAccessedAt on every recall.
    // Powers the Hebbian reinforcement term in the unified scorer —
    // "memories that are used repeatedly strengthen and rank higher."
    accessCount: Type.Number(),
    // Knowledge-graph extraction tracking. extractionContentHash is the
    // md5 of `content` as of the last successful extract_and_wire call;
    // backfill sweeps skip rows whose stored hash matches md5(content).
    extractionContentHash: Nullable(Type.String()),
    lastExtractionAt: Nullable(Type.String()),
})
export type ClawdbotMemoryItem = Static<typeof ClawdbotMemoryItem>

// A review-queue row: a memory plus why it needs a steward's attention.
export const ReviewQueueItem = Type.Composite([
    ClawdbotMemoryItem,
    Type.Object({ reviewReason: Type.Enum(MemoryReviewReason) }),
])
export type ReviewQueueItem = Static<typeof ReviewQueueItem>

// ─── Memory Feedback ─────────────────────────────────────────────────

export const MemoryFeedback = Type.Object({
    ...BaseModelSchema,
    memoryId: Type.String(),
    responseId: Nullable(Type.String()),
    rating: Type.Enum(MemoryFeedbackRating),
    comment: Nullable(Type.String()),
    createdByUserId: Type.String(),
})
export type MemoryFeedback = Static<typeof MemoryFeedback>

// ─── Request / Response DTOs ─────────────────────────────────────────

/**
 * Max accepted length for `brainId` on any request.
 *
 * The column is `varchar(21)` because `brainId` is a FOREIGN KEY to
 * `brain.id`, which is an `apId` nanoid — 21 chars exactly. It was never sized
 * for caller-chosen names.
 *
 * Without this bound the API accepted anything shorter and let Postgres reject
 * anything longer, mid-write, as `22001 value too long for type character
 * varying(21)` surfaced to the caller as a 500. A benchmark keying brains on
 * its own ids (`longmemeval_{question}_{run}`, ~29 chars) failed every write
 * that way, partway through an import, with no indication of which rows landed.
 *
 * Deliberately a length bound and NOT the full `ApId` pattern: today the write
 * path does not check that a brainId resolves to a real brain, and callers
 * (including our own benchmarks) legitimately pass short non-nanoid strings.
 * Tightening to "must be an existing brain" is a behaviour change worth making
 * deliberately, not smuggling in behind a validation fix.
 */
export const BRAIN_ID_MAX_LENGTH = 21

export const CreateMemoryItemRequest = Type.Object({
    chatbotId: Type.Optional(Type.String()),
    locationId: Type.Optional(Type.String()),
    // Tag this item as a brain's content (see ClawdbotMemoryItem.brainId).
    brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
    // Optional: when omitted, the create path infers the type from content
    // (the ingest "Auto" path — classifyType). Explicit callers still set it.
    type: Type.Optional(Type.Enum(MemoryItemType)),
    content: Type.String({ minLength: 1 }),
    category: Type.Optional(Type.String()),
    importance: Type.Optional(Type.Number({ minimum: 1, maximum: 10, default: 5 })),
    source: Type.Optional(Type.Enum(MemoryItemSource)),
    sessionKey: Type.Optional(Type.String()),
    chatIdentityId: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
    // New fields
    scope: Type.Optional(Type.Enum(MemoryScope)),
    impact: Type.Optional(Type.Enum(MemoryImpact)),
    // Bi-temporal: caller can specify when the fact became true
    // in the world (validFrom). Defaults to "now". validTo is set
    // by supersede(), not by callers. learnedAt is always "now".
    validFrom: Type.Optional(Type.String()),
})
export type CreateMemoryItemRequest = Static<typeof CreateMemoryItemRequest>

export const UpdateMemoryItemRequest = Type.Object({
    content: Type.Optional(Type.String({ minLength: 1 })),
    category: Type.Optional(Type.String()),
    importance: Type.Optional(Type.Number({ minimum: 1, maximum: 10 })),
    type: Type.Optional(Type.Enum(MemoryItemType)),
    status: Type.Optional(Type.Enum(MemoryStatus)),
    scope: Type.Optional(Type.Enum(MemoryScope)),
    confidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    // Structured metadata (e.g. a procedure/checklist/decomposition's shape).
    // Editing a typed memory re-renders `content` from this, so an admin can
    // fix a step/check without re-creating the item.
    metadata: Type.Optional(Type.Unknown()),
})
export type UpdateMemoryItemRequest = Static<typeof UpdateMemoryItemRequest>

export const ConfirmMemoryRequest = Type.Object({
    status: Type.Enum(MemoryStatus),
})
export type ConfirmMemoryRequest = Static<typeof ConfirmMemoryRequest>

export const PromoteMemoryRequest = Type.Object({
    targetScope: Type.Enum(MemoryScope),
    targetProjectId: Type.Optional(Type.String()),
})
export type PromoteMemoryRequest = Static<typeof PromoteMemoryRequest>

export const CreateMemoryFeedbackRequest = Type.Object({
    memoryId: Type.String(),
    responseId: Type.Optional(Type.String()),
    rating: Type.Enum(MemoryFeedbackRating),
    comment: Type.Optional(Type.String()),
})
export type CreateMemoryFeedbackRequest = Static<typeof CreateMemoryFeedbackRequest>

export const SearchMemoryRequest = Type.Object({
    query: Type.String({ minLength: 1 }),
    chatbotId: Type.Optional(Type.String()),
    locationId: Type.Optional(Type.String()),
    chatIdentityId: Type.Optional(Type.String()),
    scope: Type.Optional(Type.Enum(MemoryScope)),
    status: Type.Optional(Type.Enum(MemoryStatus)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50, default: 10 })),
    // Time-travel: when set, restricts results to memories that were
    // valid AND known to the agent at this point in time. ISO-8601.
    asOf: Type.Optional(Type.String()),
    // Hybrid retrieval (vector cosine + BM25 keyword blend). Defaults to
    // true on Postgres-like deployments. Set false to compare against the
    // legacy vector-only path (useful for benchmarking).
    useHybrid: Type.Optional(Type.Boolean()),
    // Override the scope-adaptive blend weight. 0 = BM25-only, 1 = vector-only.
    hybridAlpha: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    // AUTOMATIC-RECALL CALLERS ONLY. When true, a query with no semantic
    // signal ("ok", "thanks", "go ahead", a slash command) returns an empty
    // page immediately — before the query embedding, before the DB, before the
    // cross-encoder. That is the expensive part of a search, so the saving is
    // most of the round-trip rather than a slice of it.
    //
    // Opt-in and defaulted OFF because it must never apply to an explicit
    // `memory_search` tool call: an agent that deliberately searches for "ok"
    // asked for that, and silently returning nothing would be a bug wearing an
    // optimisation's clothes. Pre-turn prefetch sets it; the search tool does
    // not. See `isTrivialPrompt`.
    skipTrivialQueries: Type.Optional(Type.Boolean()),
    // A model-written restatement of `query` as an explicit question about the
    // user's stored context. Embedded IN PLACE OF `query` for the dense arm
    // only — `query` still drives BM25, the dependency keys and the date
    // window, all three of which get worse under a rewrite.
    //
    // Re-validated server-side and discarded on any doubt, so a bad rewrite
    // degrades to searching the original text rather than to a worse search.
    rewrittenQuery: Type.Optional(Type.String({ maxLength: MAX_REWRITE_CHARS })),
})
export type SearchMemoryRequest = Static<typeof SearchMemoryRequest>

export const ListMemoryRequest = Type.Object({
    scope: Type.Optional(Type.Enum(MemoryScope)),
    status: Type.Optional(Type.Enum(MemoryStatus)),
    source: Type.Optional(Type.Enum(MemoryItemSource)),
    type: Type.Optional(Type.Enum(MemoryItemType)),
    chatbotId: Type.Optional(Type.String()),
    locationId: Type.Optional(Type.String()),
    chatIdentityId: Type.Optional(Type.String()),
    // Brain division (see ClawdbotMemoryItem.brainId). `brainId` filters to one
    // brain's content; `workingMemoryOnly` returns only untagged working memory
    // (brainId IS NULL) so a brain's bulk content doesn't flood the Memories view.
    brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
    workingMemoryOnly: Type.Optional(Type.Boolean()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    offset: Type.Optional(Type.Number({ minimum: 0 })),
    // Time-travel: see SearchMemoryRequest.asOf.
    asOf: Type.Optional(Type.String()),
})
export type ListMemoryRequest = Static<typeof ListMemoryRequest>

export type MemorySearchResult = {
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
    // Unified retrieval score: weighted combination of recency,
    // importance, and similarity. See SCOPE_WEIGHTS in the memory
    // service for the per-scope weighting. Results are sorted by
    // this score, not by raw similarity.
    score: number
    // Contact this memory belongs to, when resolvable. Populated
    // server-side from `metadata.contactId` (lattice patterns and
    // most contact-scoped memories carry it). Lets clients deep-link
    // a result to the contact-detail page; null when the memory isn't
    // anchored to a single contact (e.g. project-scoped facts).
    subjectContactId: string | null
    // Bi-temporal, and the distinction matters to callers: `validFrom` is when
    // the fact became true in the WORLD, `learnedAt` is when we recorded it.
    // Omitting validFrom here meant a caller answering "when did X happen?" had
    // only the ingest timestamp to work with, so every back-dated memory looked
    // like it happened at import time. Measured on LOCOMO: temporal scored 24.5%
    // against a ~86% norm, entirely because of this.
    validFrom: string | null
    validTo: string | null
    learnedAt: string | null
    /**
     * The knowledge-graph fact that matched this query, when one did.
     *
     * The memory's own text is what was SAID; this is what it MEANS, with
     * referents and dates resolved at extraction time. They routinely differ:
     *
     *   content     "I've been playing for a month now, it's been tough but fun."
     *   matchedFact "John has been playing for drums in February 2022"
     *
     * The fact is why the memory was retrieved, and until now it was computed
     * during search and then discarded — so a caller received a turn that does
     * not contain the answer and had to re-derive it, or fail. Measured: the
     * arm improved retrieval by 19 answerable questions at k=50 and moved
     * answer accuracy by +2 of 300 (p=0.839), which is what "we found the right
     * memory and handed over the wrong text" looks like.
     *
     * Also the cheaper half of the page: a fact is ~10 tokens where the turn it
     * came from is ~40.
     */
    matchedFact?: string | null
}

// ─── Memory Graph ────────────────────────────────────────────────────
//
// Entities and edges form a typed knowledge graph anchored to the
// hierarchical memory scopes and to bi-temporal validity (validFrom /
// validTo — matching the column naming on `clawdbot_memory_item`). Edges
// optionally reference the source memory that gave rise to them,
// enabling provenance queries.

export enum MemoryEntityType {
    PERSON = 'person',
    ORG = 'org',            // organization, company, team, department
    PROJECT = 'project',
    PRODUCT = 'product',
    LOCATION = 'location',
    CONCEPT = 'concept',    // abstract topic — "OAuth", "tax compliance"
    EVENT = 'event',
    DOCUMENT = 'document',
    OTHER = 'other',
}

export const MemoryEntity = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: Nullable(Type.String()),
    // Per-brain KG isolation. Entities dedup per project, so this is
    // "first-creating brain" (not an isolation key — see MemoryEdge.brainId).
    brainId: Nullable(Type.String()),
    locationId: Nullable(Type.String()),
    chatbotId: Nullable(Type.String()),
    chatIdentityId: Nullable(Type.String()),
    scope: Type.Enum(MemoryScope),
    type: Type.Enum(MemoryEntityType),
    canonicalName: Type.String(),
    aliases: Type.Array(Type.String()),
    description: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
    // Bi-temporal validity. Most entities have validTo = null (still relevant).
    validFrom: Type.String(),
    validTo: Nullable(Type.String()),
    supersededById: Nullable(Type.String()),
})
export type MemoryEntity = Static<typeof MemoryEntity>

export const MemoryEdge = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: Nullable(Type.String()),
    // Per-brain KG isolation — the enforceable key (edges are freshly written
    // per brain). Brain-scoped graph walks filter on this. Nullable (legacy).
    brainId: Nullable(Type.String()),
    locationId: Nullable(Type.String()),
    chatbotId: Nullable(Type.String()),
    chatIdentityId: Nullable(Type.String()),
    scope: Type.Enum(MemoryScope),
    subjectId: Type.String(),       // FK → memory_entity
    predicate: Type.String(),       // e.g. "works_at", "owns", "located_in"
    objectId: Nullable(Type.String()),     // FK → memory_entity (when object is an entity)
    objectLiteral: Nullable(Type.String()), // string value when object isn't an entity (DOB, $100, "v1.2.3")
    weight: Type.Number(),          // confidence 0..1, default 1.0
    sourceMemoryId: Nullable(Type.String()), // FK → clawdbot_memory_item — provenance
    metadata: Nullable(Type.Unknown()),
    validFrom: Type.String(),
    validTo: Nullable(Type.String()),
    // Transaction-time retirement (bi-temporal): when the graph stopped
    // BELIEVING this edge (superseded by a contradicting one), distinct from
    // validTo (when the fact stopped being TRUE). Null = current.
    expiredAt: Type.Optional(Nullable(Type.String())),
})
export type MemoryEdge = Static<typeof MemoryEdge>

export const CreateMemoryEntityRequest = Type.Object({
    type: Type.Enum(MemoryEntityType),
    canonicalName: Type.String({ minLength: 1 }),
    aliases: Type.Optional(Type.Array(Type.String())),
    description: Type.Optional(Type.String()),
    scope: Type.Optional(Type.Enum(MemoryScope)),
    chatbotId: Type.Optional(Type.String()),
    chatIdentityId: Type.Optional(Type.String()),
    locationId: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
})
export type CreateMemoryEntityRequest = Static<typeof CreateMemoryEntityRequest>

export const CreateMemoryEdgeRequest = Type.Object({
    subjectId: Type.String(),
    predicate: Type.String({ minLength: 1 }),
    objectId: Type.Optional(Type.String()),
    objectLiteral: Type.Optional(Type.String()),
    weight: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    sourceMemoryId: Type.Optional(Type.String()),
    scope: Type.Optional(Type.Enum(MemoryScope)),
    metadata: Type.Optional(Type.Unknown()),
    /** Bi-temporal start of validity. Defaults to now(). Set it when the fact
     * is dated in the past ("she has worked there since 2019"). */
    validFrom: Type.Optional(Type.String()),
    /** Free-text justification, stored on the provenance record. */
    reason: Type.Optional(Type.String()),
})
export type CreateMemoryEdgeRequest = Static<typeof CreateMemoryEdgeRequest>

// ─── Edge provenance ─────────────────────────────────────────────────
//
// "How did this assertion get here?" is the question memory-poisoning
// defence turns on, and it is not answerable from the row today: a
// hand-curated edge and an LLM guess are byte-identical apart from
// `sourceMemoryId`. `metadata.provenance` closes that — every writer
// stamps how the edge came to be, and hand-curation is the top tier.
//
// It lives in `metadata` rather than a column so the trust ladder can grow
// without a migration per rung; it is still queryable
// (`metadata->'provenance'->>'source' = 'manual'`).

/** Metadata key under which {@link MemoryEdgeProvenance} is stored. */
export const MEMORY_EDGE_PROVENANCE_KEY = 'provenance'

/**
 * Trust ladder for a graph assertion, highest first. An edge with no
 * provenance record predates this field and is treated as
 * {@link MemoryEdgeAssertionSource.EXTRACTION} — the conservative default,
 * because assuming an unlabelled edge was hand-curated is exactly the
 * mistake a poisoning attack wants us to make.
 *
 * Distinct from, and orthogonal to, `MemoryProvenanceTier` in
 * ./memory-precedence: the tier says WHOSE knowledge a memory is (local vs a
 * licensed brain vs base), this says by WHAT MECHANISM an edge came to exist.
 * MANUAL is the edge-level counterpart of `HUMAN_VERIFIED` — when the
 * precedence resolver grows an edge-aware arm, that is the mapping.
 */
export enum MemoryEdgeAssertionSource {
    /** A human asserted it in the console. Highest trust in the graph. */
    MANUAL = 'manual',
    /** Deterministic builder over structured metadata (no model in the loop). */
    STRUCTURAL = 'structural',
    /** Model/engine extraction from a memory's free text. */
    EXTRACTION = 'extraction',
    /** Bulk load or sync from another store — trust is whatever that store's was. */
    IMPORT = 'import',
}

/**
 * Why an edge stopped being current. The distinction is the whole point of
 * keeping two time axes: a CHANGE is the world moving on (the edge was true
 * and then wasn't), a CORRECTION is us having been wrong (it was never true).
 * They must not be conflated — a reader asking "what did we believe last
 * month" gets a different, and only correct, answer from each.
 */
export enum MemoryEdgeRetirementKind {
    /** The fact stopped being true at `validTo`. History before that stands. */
    CHANGE = 'change',
    /** The assertion was never true. Its valid-time window collapses to zero
     * and `expiredAt` records when we stopped believing it. */
    CORRECTION = 'correction',
}

export const MemoryEdgeProvenance = Type.Object({
    source: Type.Enum(MemoryEdgeAssertionSource),
    /** Principal id of the human or service that asserted it. */
    actorId: Type.Optional(Type.String()),
    actorType: Type.Optional(Type.String()),
    assertedAt: Type.Optional(Type.String()),
    /** Edge id this assertion replaces, when it came from a revision. */
    supersedes: Type.Optional(Type.String()),
    /** Why the assertion was made or replaced. */
    reason: Type.Optional(Type.String()),
})
export type MemoryEdgeProvenance = Static<typeof MemoryEdgeProvenance>

/** Metadata key stamped on the OLD edge so history is walkable forwards. */
export const MEMORY_EDGE_SUPERSEDED_BY_KEY = 'supersededByEdgeId'
/** Metadata key recording how and by whom an edge was retired. */
export const MEMORY_EDGE_RETIREMENT_KEY = 'retirement'

/**
 * Read the provenance off an edge's metadata, defaulting an unlabelled edge
 * to EXTRACTION. Shared so the console badge and any server-side trust
 * weighting agree on what an edge is; a divergence here would be a security
 * bug rather than a cosmetic one.
 */
export function edgeAssertionSource(
    metadata: unknown,
): MemoryEdgeAssertionSource {
    const record = metadata as Record<string, unknown> | null | undefined
    const provenance = record?.[MEMORY_EDGE_PROVENANCE_KEY] as
        | { source?: unknown }
        | undefined
    const source = provenance?.source
    const known = Object.values(MemoryEdgeAssertionSource) as string[]
    return typeof source === 'string' && known.includes(source)
        ? (source as MemoryEdgeAssertionSource)
        : MemoryEdgeAssertionSource.EXTRACTION
}

/** True when a human hand-asserted this edge. */
export function isManuallyAssertedEdge(metadata: unknown): boolean {
    return edgeAssertionSource(metadata) === MemoryEdgeAssertionSource.MANUAL
}

/**
 * Replace one assertion with another.
 *
 * Deliberately NOT a PATCH. This graph is bi-temporal, so "change a
 * relationship" is retire-then-assert: the previous edge keeps its row and its
 * validity window, and a new row carries the corrected claim forward. A
 * destructive update would make "what did the graph believe in March" —
 * the reason the two time axes exist at all — unanswerable.
 *
 * Omitted fields are carried forward from the edge being revised, so
 * re-labelling a predicate does not silently reset the weight.
 */
export const ReviseMemoryEdgeRequest = Type.Object({
    predicate: Type.Optional(Type.String({ minLength: 1 })),
    /** Re-target onto an entity. Clears `objectLiteral`. */
    objectId: Type.Optional(Type.String()),
    /** Re-target onto a literal value. Clears `objectId`. */
    objectLiteral: Type.Optional(Type.String()),
    weight: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    scope: Type.Optional(Type.Enum(MemoryScope)),
    /** CHANGE (default) bounds the old edge at `at`; CORRECTION voids it. */
    kind: Type.Optional(Type.Enum(MemoryEdgeRetirementKind)),
    /** When the change took effect. Ignored for CORRECTION. Defaults to now(). */
    at: Type.Optional(Type.String()),
    reason: Type.Optional(Type.String()),
})
export type ReviseMemoryEdgeRequest = Static<typeof ReviseMemoryEdgeRequest>

export const RetireMemoryEdgeRequest = Type.Object({
    at: Type.Optional(Type.String()),
    kind: Type.Optional(Type.Enum(MemoryEdgeRetirementKind)),
    reason: Type.Optional(Type.String()),
})
export type RetireMemoryEdgeRequest = Static<typeof RetireMemoryEdgeRequest>

/**
 * One assertion in an edge's supersession chain, oldest first. The chain is
 * what makes an edit auditable: each entry says what was claimed, over which
 * period, on whose authority, and why it was replaced.
 */
export type MemoryEdgeRevision = {
    id: string
    predicate: string
    objectId: string | null
    /** Resolved name for `objectId`, so a history view needs no second fetch. */
    objectName: string | null
    objectLiteral: string | null
    weight: number
    validFrom: string
    validTo: string | null
    expiredAt: string | null
    sourceMemoryId: string | null
    provenance: MemoryEdgeProvenance | null
    retirement: {
        kind: MemoryEdgeRetirementKind
        actorId?: string
        reason?: string
        at?: string
    } | null
    /** True for the entry the history was requested for. */
    isRequested: boolean
    /** True when this assertion is the one currently in force. */
    isCurrent: boolean
}

/**
 * Walk outward from a seed entity up to `hops` edges away, returning the
 * sub-graph that's valid at `asOf`. Lets callers ask "what do we know about
 * Sarah's organization's projects?" with a single request.
 */
export const TraverseGraphRequest = Type.Object({
    entityId: Type.String(),
    hops: Type.Optional(Type.Number({ minimum: 1, maximum: 3, default: 1 })),
    predicates: Type.Optional(Type.Array(Type.String())), // filter by predicate
    asOf: Type.Optional(Type.String()),
    /**
     * Also return edges whose object is a literal rather than an entity.
     *
     * OFF by default, and that default is load-bearing: a literal object is a
     * dead end, so including them changes what a *walk* means, and every
     * existing caller (org-chain rollup, cross-brain walk, retrieval) is tuned
     * against the entity-only shape. The relationship editor opts in because
     * a literal edge is still a relationship somebody asserted, and hiding it
     * would show an editor over a fraction of the real graph.
     *
     * Literal edges are always terminal: they are emitted at the hop of the
     * node they hang off, and never extend the frontier.
     */
    includeLiterals: Type.Optional(Type.Boolean()),
})
export type TraverseGraphRequest = Static<typeof TraverseGraphRequest>

export type GraphTraversalEdge = {
    id: string                      // edge primary key — needed for invalidation
    subject: MemoryEntity
    predicate: string
    object: MemoryEntity | null    // null when objectLiteral is set
    objectLiteral: string | null
    weight: number
    validFrom: string
    validTo: string | null
    sourceMemoryId: string | null
    hop: number                     // 1-indexed distance from seed
    /**
     * Edge metadata — carries the provenance record the console badges off.
     * Optional because helpers and fixtures construct this shape without it.
     */
    metadata?: unknown
    /** Transaction-time retirement. Optional for the same reason. */
    expiredAt?: string | null
}
