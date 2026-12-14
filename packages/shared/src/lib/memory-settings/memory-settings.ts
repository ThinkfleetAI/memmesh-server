import { Static, Type } from '@sinclair/typebox'

import { MemoryPrecedencePolicy } from '../clawdbot/memory-precedence'

/**
 * Project-level memory/prediction fine-tuning knobs — shell-injected defaults
 * over the existing engine request fields. Stored on
 * `project.metadata.memorySettings`; every field is optional and, when unset,
 * the engine's own defaults apply. The shell fills a request slot from these
 * only when the caller omits it, so a per-request value always wins.
 *
 * Distinct from the retrieval *weight blend* (engine-side, per-project, tuned
 * from the Tuning page sliders): weights decide how retrieved memory is
 * ranked, these decide what the shell asks the engine for in the first place.
 */
export const MemorySettings = Type.Object({
    predict: Type.Optional(Type.Object({
        horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),      // engine default 30
        limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),            // default 20
        minConfidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),      // default 0.5
        occurrencesPerPattern: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    })),
    context: Type.Optional(Type.Object({
        maxTokens: Type.Optional(Type.Number({ minimum: 1, maximum: 128_000 })),    // default 2000
        memoryLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
        predictionLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    })),
    retrieval: Type.Optional(Type.Object({
        useHybrid: Type.Optional(Type.Boolean()),                                   // default true
        hybridAlpha: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),        // 0 = BM25, 1 = vector
        // Cross-encoder rerank (issue #191): rescore the hybrid candidate pool
        // query↔document before slicing to `limit`. Only takes effect when the
        // global env AP_MEMORY_RERANK_ENABLED is on AND a reranker URL is set —
        // where no reranker is deployed this is inert. Default (unset) = ON
        // wherever the reranker IS configured; set false to opt this project out.
        rerank: Type.Optional(Type.Boolean()),
        // How the KG signal and the cross-encoder are COMBINED.
        //
        // 'blend' (default, current behaviour) applies the dep boost to
        // `similarity` and the reranker then OVERWRITES it:
        //     similarity = blend*rr + (1-blend)*similarity
        // With blend=0.7 that keeps 30% of a boost worth ~0.05, against a rerank
        // term spanning 0.7 — roughly 47:1. Measured: the boost is +61 questions
        // at all@1 (p=0.0003) with rerank OFF and statistically invisible with it
        // ON, and two separate KG improvements both landed flat because of it.
        //
        // 'rrf' fuses the two RANKINGS instead, so incommensurate score scales
        // stop mattering. USER-facing: a brain whose value is structural (people,
        // events, attributes) wants the KG to survive; a prose brain may not.
        fusion: Type.Optional(Type.Union([Type.Literal('blend'), Type.Literal('rrf')])),
        // Weight of the KG arm inside RRF, relative to the reranker arm at 1.0.
        fusionKgWeight: Type.Optional(Type.Number({ minimum: 0, maximum: 4 })),
        // Dependency-key boost: fold spaCy-derived (subject, predicate, object)
        // matches between the query and each candidate into the hybrid score,
        // BEFORE the rerank pool is sliced. Measured on 1,961 questions, paired
        // McNemar against pure dense: all@1 +69 (p=1.2e-09), all@5 +57
        // (p=3.5e-11), all@10 +42 (p=1.6e-08).
        //
        // Default OFF, unlike `rerank`: this is new, measured on a single
        // corpus, and depends on the dep columns being backfilled — a project
        // whose memories have not been parsed would get no boost anyway, so
        // opting in is both safer and more honest than defaulting on.
        // Requires AP_MEMORY_DEP_BOOST_ENABLED and MEMORY_DEP_PARSE_URL.
        // KG FETCH arm: let the knowledge graph RETRIEVE, not just re-score.
        // Measured: 70.4% of failures have gold missing from a 150-deep dense
        // pool, and 80.8% of that missing gold shares a SELECTIVE key with the
        // query — the graph could reach it, we just never asked it to.
        // USER-facing: a structured brain benefits most; a prose brain with few
        // distinctive keys will see little and can turn it off.
        kgFetch: Type.Optional(Type.Boolean()),
        // KG FACT arm: match questions against graph edges rendered as
        // sentences and embedded, so the graph is reachable BY MEANING rather
        // than by lexical key overlap. Distinct from kgFetch, which re-scores
        // using dependency keys.
        //
        // Togglable per project because it is the only way to A/B the whole
        // graph channel without a redeploy. Measuring it used to mean flipping
        // an env var and rolling every pod, which is slow enough that the arm
        // went unmeasured across several corpora while it was silently inert.
        // Defaults to on wherever the env var enables it, so this narrows
        // behaviour and never widens it.
        kgFactIndex: Type.Optional(Type.Boolean()),
        /**
         * SUBJECT ENUMERATION: answer "what/which things" by listing every
         * value the graph holds for a subject, instead of returning the top-k
         * most similar turns.
         *
         * This targets the largest measured failure mode: multi-item gold
         * answers are 42% of benchmark questions and score 66.1% strict vs
         * 91.3% under a partial-credit rubric -- a 25-point gap that exists
         * because top-k returns ONE instance plus near-duplicates of it, never
         * the set. A better answerer prompt does not fix it (2 of 33).
         *
         * Togglable per project because the arm was switched off on a -19 point
         * LongMemEval result measured when the graph held ~23 usable edges per
         * 689 memories. It now holds thousands per subject, so that verdict is
         * about inputs that no longer exist -- and re-testing it must not cost a
         * deploy per experiment.
         */
        subjectEnum: Type.Optional(Type.Boolean()),
        /**
         * Collapse near-duplicate memories before the page is cut.
         *
         * Default ON. Conversational corpora restate facts, and dense
         * retrieval rewards restatements, so the best match arrives with
         * paraphrases of itself and squeezes out distinct facts. Off for a
         * caller who genuinely wants every phrasing (audit, provenance).
         */
        dedupePage: Type.Optional(Type.Boolean()),
        /**
         * Append a row saying how many near-miss memories were NOT returned.
         *
         * DEFAULT OFF: measured, and it does not discriminate. The near-miss
         * count came back 41/41/34/38 on enumeration, single-date and yes/no
         * questions alike, because it tracks the flatness of a query's score
         * distribution rather than whether the answer needs several items.
         * On for callers who want it anyway; the real multiplicity signal
         * belongs in the graph (subject enumeration), not in scores.
         */
        coverageSignal: Type.Optional(Type.Boolean()),
        /**
         * Annotate first-person possessives in returned memories with whose
         * they are: "in my slipper" comes back "in my [Melanie's] slipper".
         *
         * Default ON. A stored turn keeps the words the speaker used, which
         * makes "my" unresolvable for every reader who is not that speaker —
         * and we already hold the speaker, so leaving the join to the caller is
         * withholding something we know. Applied to the returned copy only;
         * stored text is never rewritten.
         *
         * Off for callers who want the turn exactly as spoken and nothing else
         * — transcript display, provenance, or anywhere the bracket would be
         * read as part of what the person said.
         */
        firstPersonResolution: Type.Optional(Type.Boolean()),
        /**
         * How many memories a search returns when the caller does not say.
         *
         * 50 is the product default and the setting our published benchmark
         * numbers are measured at, so changing it changes what those numbers
         * describe. Exposed because the right value is a property of the
         * CALLER, not of us: a cheap model with a small context wants fewer, an
         * agent doing multi-hop reasoning over a large brain wants more, and
         * only the person wiring it up knows which they are.
         *
         * Every memory returned is tokens the caller pays for on every turn, so
         * this is the main cost dial a customer has.
         */
        defaultLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
        /**
         * The most a single search may return, whatever the caller asks for.
         *
         * A ceiling rather than a default: it bounds the reranker's work and the
         * page a caller can pull in one request. Raise it for brains where
         * recall matters more than latency.
         */
        maxLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
        depBoost: Type.Optional(Type.Boolean()),
        // How hard the structural signal pushes against pure semantic
        // similarity, 0..1. Measured optimum 0.10 — swept at
        // 0.02/0.05/0.10/0.20 over 1,973 questions, all@1 went
        // 29.7/30.9/32.0/30.9, an interior peak.
        //
        // USER-FACING, and phrased for a user rather than an implementer:
        // "how much to trust relationships vs. wording". A brain of structured
        // records wants this higher than a brain of free-form conversation,
        // and only the person who built the brain knows which they have.
        depBoostWeight: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        // Weight each matched key by log(N/df) — how RARE the key is in this
        // brain — instead of by a fixed per-class hierarchy. Beat the hand-set
        // weights on the same 1,961 questions: all@3 +27 (p=0.0032), all@5 +19
        // (p=0.018), never worse.
        //
        // A toggle rather than a constant because it needs the key-stats table
        // populated; with no stats it falls back to the class weights rather
        // than silently scoring everything zero.
        depUseIdf: Type.Optional(Type.Boolean()),
        // OPERATOR-ONLY. Per-class fallback weights, used when IDF is off or
        // stats are missing. Deliberately NOT surfaced in the product UI: their
        // effect cannot be described without explaining dependency parsing, and
        // a knob whose result a user cannot evaluate is a trap, not a feature.
        depKeyWeights: Type.Optional(Type.Object({
            predicateObject: Type.Optional(Type.Number({ minimum: 0, maximum: 10 })),
            subjectPredicate: Type.Optional(Type.Number({ minimum: 0, maximum: 10 })),
            predicate: Type.Optional(Type.Number({ minimum: 0, maximum: 10 })),
        })),
    })),
    /**
     * Session-scoped fact extraction, run on a schedule.
     *
     * OPT-IN, unlike the fact-index sweep. That one only embeds text that
     * already exists and is effectively free; this one is an LLM call per
     * session, so switching it on for everyone would spend a customer's
     * money on work they never asked for.
     *
     * Worth opting into: extraction resolves referents and dates that the
     * raw turn does not carry -- "I've been playing for a month now"
     * becomes "John has been playing drums since February 2022" -- and
     * without the schedule those facts only exist for conversations someone
     * processed by hand.
     */
    sessionExtraction: Type.Optional(Type.Object({
        enabled: Type.Optional(Type.Boolean()),
        /** Sessions per cycle. A ceiling on spend, not a target. */
        maxSessionsPerCycle: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    })),
    consolidate: Type.Optional(Type.Object({
        threshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),          // cosine "same memory", default 0.92
        scanLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 10_000 })),     // default 1000
    })),
    // Auto-learned specialized brains (issue #181). Opt-in, per project. When
    // enabled, the scheduled MEMORY_AUTO_BRAIN_TICK job induces reasoning
    // memories from this project's own stored memories and maintains ONE
    // DRAFT brain from them for human review (never auto-published). Default
    // OFF — a project must opt in AND the job's env flag must be set for
    // anything to run.
    autoBrain: Type.Optional(Type.Object({
        enabled: Type.Optional(Type.Boolean()),                                     // default false
    })),
    // Which memory wins when two disagree (steward-managed policy). Unset =
    // DEFAULT_PRECEDENCE_POLICY (human-verified > local > licensed-brain > base).
    precedence: Type.Optional(MemoryPrecedencePolicy),
})
export type MemorySettings = Static<typeof MemorySettings>

export const UpdateMemorySettingsRequest = MemorySettings
export type UpdateMemorySettingsRequest = Static<typeof UpdateMemorySettingsRequest>
