import { Static, Type } from '@sinclair/typebox'

/**
 * Reasoning trace — how one task was actually worked through.
 *
 * The raw material of the reasoning layer. A PROCEDURE is the distilled,
 * reusable form; a trace is one instance of the job being done. Enough traces
 * of the same shape cluster into a candidate procedure, which a steward then
 * confirms before any model is told to follow it.
 *
 * Storage: a ClawdbotMemoryItem with type = REASONING_TRACE. The structured
 * shape below lives on `metadata`; `content` holds the rendered text.
 *
 * This mirrors `TraceMetadata` in the Rust engine (crates/core/src/trace.rs)
 * field for field, in the same camelCase the engine serialises. The engine has
 * written these rows since RecordTrace shipped; the TypeScript side simply had
 * no name for them, so the console could not list or filter the corpus that
 * every induced procedure is derived from.
 */

/**
 * One step of a trace: what was done, optionally with the tool used and what
 * came back.
 *
 * The tool matters more than it looks. It is a large part of a trace's "shape"
 * when traces are clustered, and it is what survives induction into a
 * procedure step — a procedure whose steps name their tools can be replayed,
 * one whose steps are prose can only be read.
 */
export const ReasoningTraceStep = Type.Object({
    text: Type.String({ minLength: 1 }),
    tool: Type.Optional(Type.String()),
    result: Type.Optional(Type.String()),
})
export type ReasoningTraceStep = Static<typeof ReasoningTraceStep>

export const ReasoningTraceMetadata = Type.Object({
    /** The question or task this trace answered. */
    question: Type.String({ minLength: 1 }),
    /** The ordered reasoning steps. */
    steps: Type.Array(ReasoningTraceStep),
    /** The answer reached, if one was. */
    answer: Type.Optional(Type.String()),
    /**
     * Did the answer hold up? `true` verified correct, `false` verified wrong,
     * ABSENT means nothing checked it.
     *
     * A tri-state rather than a boolean, and the distinction is load-bearing:
     * only `true` is eligible for induction. Absent must never be read as, or
     * defaulted to, success — induction turns exemplars into method that is
     * later injected as proven, so an optimistic default would manufacture
     * authority out of a model's self-assessment. Traces verified WRONG are not
     * waste either; they are counterexamples.
     */
    verified: Type.Optional(Type.Boolean()),
    /**
     * How it was checked ("tests passed", "human review", "matched gold").
     * Without this a `verified` flag is an unfalsifiable assertion.
     */
    verification: Type.Optional(Type.String()),
    /** Memory ids the reasoning actually leaned on — provenance. */
    evidenceMemoryIds: Type.Optional(Type.Array(Type.String())),
    /** Wall-clock cost of the reasoning, if the caller measured it. */
    durationMs: Type.Optional(Type.Number()),
    /** Which model did the reasoning, so an induced procedure records what it was proven against. */
    model: Type.Optional(Type.String()),
})
export type ReasoningTraceMetadata = Static<typeof ReasoningTraceMetadata>

/**
 * Is this trace eligible to be induced into a procedure?
 *
 * The single gate the whole reasoning layer rests on. Exported so the console
 * can show an operator which traces will actually feed induction, rather than
 * leaving them to infer it from a tri-state field.
 */
export function isInducibleTrace(meta: ReasoningTraceMetadata): boolean {
    return meta.verified === true
}

/**
 * Render a trace into the injectable `content` string. Pure and deterministic,
 * and kept in step with the engine's `TraceMetadata::render`.
 */
export function renderTraceContent(meta: ReasoningTraceMetadata): string {
    const lines: string[] = [`Question: ${meta.question.trim()}`]

    lines.push('Steps:')
    meta.steps.forEach((step, i) => {
        const tool = step.tool && step.tool.trim() ? ` [${step.tool.trim()}]` : ''
        const result =
            step.result && step.result.trim() ? ` → ${step.result.trim()}` : ''
        lines.push(`${i + 1}. ${step.text.trim()}${tool}${result}`)
    })

    if (meta.answer && meta.answer.trim()) {
        lines.push(`Answer: ${meta.answer.trim()}`)
    }

    // The verdict is rendered next to what produced it, never alone: "verified"
    // without a checker is an assertion nobody can falsify.
    if (meta.verified === true) {
        const by = meta.verification?.trim()
        lines.push(`Verified: yes${by ? ` (${by})` : ''}`)
    }
    else if (meta.verified === false) {
        const by = meta.verification?.trim()
        lines.push(`Verified: NO — counterexample${by ? ` (${by})` : ''}`)
    }
    else {
        lines.push('Verified: not checked')
    }

    return lines.join('\n')
}
