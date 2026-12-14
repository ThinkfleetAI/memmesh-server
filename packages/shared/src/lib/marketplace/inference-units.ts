/**
 * Inference accounting — the single meter every LLM/embedding-backed operation
 * charges against.
 *
 * WHY THIS EXISTS
 *
 * Predictions used to be the only inference we metered. Everything else that
 * burns an LLM or an embedding model — reflect, consolidate, dedup, embedding
 * backfill, context assembly, behaviour discovery, vertical estimators — ran
 * unmetered and uncapped. A free-tier user could sit on `/context/batch` (500
 * subjects per call) or `/embeddings/backfill` and spend our money without limit.
 *
 * So: one meter, `memory.inference_units.used`. Every path that costs us model
 * spend charges units against it, weighted by roughly what it costs. Then the
 * spend is covered on BOTH sides of the coin:
 *
 *   own usage       → billed to the caller's own MemMesh plan (bundle + overage)
 *   marketplace     → the SELLER burned it serving a buyer, so it's recorded in
 *                     the call ledger and NETTED OFF THEIR PAYOUT at settlement.
 *                     A paid brain is never capped — the seller is earning on
 *                     those calls and can afford the COGS.
 *
 * A "unit" is roughly one cheap model call: a single embedding, or one short
 * reranker pass. Everything else is priced as a multiple of that.
 *
 * ⚠️ THESE WEIGHTS ARE ESTIMATES AND MUST BE CALIBRATED against real engine
 * spend before they're used to bill anyone. They are deliberately relative (not
 * absolute currency) so recalibration is one table, and the money conversion
 * lives in one place: marketplace_settings.inferenceCostPerUnitMicros.
 */

export enum InferenceOp {
    /** Vector/keyword search: embed the query, rerank the candidates. */
    SEARCH = 'search',
    /** Assemble a context bundle for one subject. */
    BUILD_CONTEXT = 'build_context',
    /** Per-subject cost of a batched context build (×500 on a full batch). */
    BUILD_CONTEXT_PER_SUBJECT = 'build_context_per_subject',
    /** Forward prediction — LLM over the subject's history. */
    PREDICT = 'predict',
    /** Prediction across a whole cohort. Much heavier. */
    PREDICT_COHORT = 'predict_cohort',
    /** LLM synthesis of higher-order insights over many memories. */
    REFLECT = 'reflect',
    /** Deductive (LLM) consolidation pass. */
    LLM_CONSOLIDATE = 'llm_consolidate',
    /** Semantic dedup — embeddings + cosine over the scan window. */
    DEDUP = 'dedup',
    /** Per-item cost of an embedding backfill batch. */
    EMBED_PER_ITEM = 'embed_per_item',
    /** Vision/multimodal ingestion. The most expensive thing we do per item. */
    INGEST_MEDIA = 'ingest_media',
    /** Emergent behaviour discovery — clustering + LLM labelling. */
    DISCOVER_BEHAVIORS = 'discover_behaviors',
    /** Vertical estimator (health/finance). */
    ESTIMATE = 'estimate',
    /** Pattern extraction over a subject's history. */
    EXTRACT_PATTERNS = 'extract_patterns',
    /** Spreading-activation prefetch. Embedding lookups. */
    PREFETCH_RELATED = 'prefetch_related',
    /** Memory mining. */
    MINE = 'mine',
    /** Behavioural profile assembly. */
    PROFILE = 'profile',
    /** Write-path LLM extraction of durable facts from an observed turn. Charged
     * per extracted MEMORY (one observe can yield several). */
    EXTRACT_MEMORY = 'extract_memory',
    /** Write-path LLM knowledge-graph extraction (entities + typed edges) per
     * extracted memory. Heavier than EXTRACT_MEMORY (entity resolution + edge
     * writes). This is the pass that makes multi-hop a graph query. */
    EXTRACT_KG = 'extract_kg',
    /** Match a task against procedures' declared triggers. Purely symbolic —
     * token overlap over one scoped query, no embedding and no LLM — so it is
     * the cheapest op we bill for. */
    MATCH_PROCEDURES = 'match_procedures',
}

/**
 * Cost of each operation in inference units. 1 unit ≈ one embedding / one short
 * reranker pass.
 *
 * Ops marked PER_ITEM / PER_SUBJECT are multiplied by the batch size at the call
 * site — that's the whole point: an unbounded batch must cost proportionally,
 * or `/context/batch` with 500 subjects looks as cheap as one.
 */
export const INFERENCE_UNITS: Record<InferenceOp, number> = {
    [InferenceOp.SEARCH]: 1,
    [InferenceOp.BUILD_CONTEXT]: 3,
    [InferenceOp.BUILD_CONTEXT_PER_SUBJECT]: 3,
    [InferenceOp.PREDICT]: 5,
    [InferenceOp.PREDICT_COHORT]: 25,
    [InferenceOp.REFLECT]: 25,
    [InferenceOp.LLM_CONSOLIDATE]: 25,
    [InferenceOp.DEDUP]: 10,
    [InferenceOp.EMBED_PER_ITEM]: 1,
    [InferenceOp.INGEST_MEDIA]: 30,
    [InferenceOp.DISCOVER_BEHAVIORS]: 20,
    [InferenceOp.ESTIMATE]: 8,
    [InferenceOp.EXTRACT_PATTERNS]: 12,
    [InferenceOp.PREFETCH_RELATED]: 2,
    [InferenceOp.MINE]: 12,
    [InferenceOp.PROFILE]: 3,
    // Write-path LLM extraction — one call per extracted memory. KG is heavier
    // (entity resolution + edge writes) than plain fact extraction.
    [InferenceOp.EXTRACT_MEMORY]: 10,
    [InferenceOp.EXTRACT_KG]: 12,
    // No inference at all: one scoped DB read plus token overlap. Priced at the
    // floor rather than at zero so the call is still metered and visible.
    [InferenceOp.MATCH_PROCEDURES]: 1,
}

/** Units for one call of `op`, scaled by batch size where the op is per-item. */
export function inferenceUnitsFor(op: InferenceOp, quantity = 1): number {
    return INFERENCE_UNITS[op] * Math.max(1, quantity)
}

/** Convert inference units to whole cents at the configured rate. */
export function inferenceCostCentsFor(units: number, costPerUnitMicros: number): number {
    // micros are 1e-6 USD; cents are 1e-2 USD → 10,000 micros per cent.
    return Math.round((units * costPerUnitMicros) / 10_000)
}
