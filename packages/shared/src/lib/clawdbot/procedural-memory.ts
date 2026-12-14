import { Static, Type } from '@sinclair/typebox'

/**
 * Procedural memory — "how the team does this job." Memory can't raise a
 * model's reasoning *ceiling*, but it can raise the floor and hit-rate by
 * retrieving *procedures, not facts*: a stored goal + ordered steps + known
 * failure modes, injected as an explicit exemplar. A large fraction of
 * deployed "reasoning failures" are actually strategy failures (wrong
 * approach); a procedure supplies the approach.
 *
 * Storage: a ClawdbotMemoryItem with type = PROCEDURE. The structured shape
 * below lives on `metadata`; `content` holds the rendered, directly-injectable
 * text (renderProcedureContent) so the prompt hot-path never has to read
 * metadata. A procedure is the same memory primitive at a portable scope, so
 * it packages/ships as a "reasoning brain" with no extra machinery.
 */

/** A single step in a procedure. `pitfall` is an optional inline warning. */
export const ProcedureStep = Type.Object({
    text: Type.String({ minLength: 1 }),
    pitfall: Type.Optional(Type.String()),
    /**
     * The tool this step invokes, when known. Carried through induction from
     * the traces the step was distilled from (a strict majority must agree, so
     * absence means "the traces disagreed" or "this step called nothing" — it
     * is never guessed).
     *
     * Deliberately NOT rendered into `content`: renderProcedureContent is a
     * byte-for-byte contract with the Rust engine's ProceduralMetadata::render,
     * asserted on both sides. A step that names a tool is the difference
     * between method a model reads and method a model can replay, and that
     * belongs in structured metadata rather than in prose whose format is
     * pinned.
     */
    tool: Type.Optional(Type.String()),
})
export type ProcedureStep = Static<typeof ProcedureStep>

export const ProceduralMemoryMetadata = Type.Object({
    /** What the procedure accomplishes. */
    goal: Type.String({ minLength: 1 }),
    /** When to reach for it — the retrieval/trigger condition, in words. */
    whenToUse: Type.Optional(Type.String()),
    /** Ordered steps. */
    steps: Type.Array(ProcedureStep),
    /** Known failure modes / anti-patterns — what NOT to do and why. */
    failureModes: Type.Optional(Type.Array(Type.String())),
})
export type ProceduralMemoryMetadata = Static<typeof ProceduralMemoryMetadata>

/**
 * Render a procedure into the injectable `content` string. Kept pure and
 * deterministic so it's testable and identical at author-time and any later
 * re-render. The shape is a compact, model-friendly how-to block.
 */
export function renderProcedureContent(meta: ProceduralMemoryMetadata): string {
    const lines: string[] = [`Goal: ${meta.goal.trim()}`]

    if (meta.whenToUse && meta.whenToUse.trim()) {
        lines.push(`When: ${meta.whenToUse.trim()}`)
    }

    lines.push('Steps:')
    meta.steps.forEach((step, i) => {
        const pitfall =
            step.pitfall && step.pitfall.trim()
                ? ` (watch out: ${step.pitfall.trim()})`
                : ''
        lines.push(`${i + 1}. ${step.text.trim()}${pitfall}`)
    })

    const failures = (meta.failureModes ?? []).filter((f) => f.trim())
    if (failures.length > 0) {
        lines.push('Avoid:')
        failures.forEach((f) => lines.push(`- ${f.trim()}`))
    }

    return lines.join('\n')
}
