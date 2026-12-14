/**
 * Capability library — the shared, typed catalog of deterministic tools a brain
 * can activate (Brain Studio "Tools" tab). See docs/specs/brain-manifest.md and
 * docs/specs/brain-studio-ia.md.
 *
 * Two kinds:
 *  - ANSWER  tools turn retrieved facts + a question into a deterministic answer
 *            on the customer path (cost-negative; replaces the LLM for the
 *            structured tier). They MUST abstain rather than guess.
 *  - INGEST  tools normalize/canonicalize at write time (date/unit/entity).
 *            These run inside the engine today; registered here as catalog
 *            descriptors so the UI/manifest can list + activate them.
 */

export enum CapabilityKind {
    ANSWER = 'answer',
    INGEST = 'ingest',
}

/** Input to an answer-time tool: the question + the retrieved fact lines. */
export type AnswerContext = {
    question: string
    contexts: string[]
    config?: Record<string, unknown>
}

/**
 * An answer-time tool either produces a deterministic answer or ABSTAINS.
 * Abstention is a feature: the query then routes to the (cheap/self-hosted) LLM
 * tail. A tool must never emit a low-confidence guess.
 */
export type AnswerResult =
    | { status: 'answered', answer: string, evidence: string[] }
    | { status: 'abstain', reason: string }

/** The success arm of AnswerResult (what the router returns when a tool answers). */
export type AnsweredResult = Extract<AnswerResult, { status: 'answered' }>

/** Catalog metadata every capability exposes (what the UI lists). */
export type CapabilityDescriptor = {
    ref: string
    name: string
    description: string
    kind: CapabilityKind
    /** Human-readable cost note for the UI, e.g. "$0 — no LLM call". */
    costNote: string
    /** Optional JSON-schema-ish descriptor of per-brain config params. */
    configSchema?: Record<string, unknown>
}

/** An executable answer-time capability. */
export interface AnswerCapability extends CapabilityDescriptor {
    kind: CapabilityKind.ANSWER
    /** Cheap routing predicate: could this tool answer this question? */
    applies(ctx: AnswerContext): boolean
    /** Deterministic execution. Returns an answer or abstains. Never throws. */
    run(ctx: AnswerContext): AnswerResult
}
