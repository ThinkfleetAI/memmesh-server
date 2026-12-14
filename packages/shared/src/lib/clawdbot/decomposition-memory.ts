import { Static, Type } from '@sinclair/typebox'

/**
 * Decomposition-template memory — the reasoning *scaffold*.
 *
 * The third reasoning memory alongside procedure (how to DO) and checklist (how
 * to VERIFY): a template that splits a class of question into the sub-problems
 * to resolve first, then synthesize. Small models most often miss multi-step
 * questions not by getting a sub-answer wrong but by never decomposing — they
 * answer in one leap. Retrieved for a class of task and injected as the scaffold
 * to work through before answering.
 *
 * Storage: a ClawdbotMemoryItem with type = DECOMPOSITION. Structured shape on
 * `metadata`; `content` holds the rendered, directly-injectable text
 * (renderDecompositionContent). The shape + render are kept identical to the
 * engine's `memory_core::decomposition` so author-time and server-side renders
 * agree byte-for-byte.
 */

/** One sub-problem to resolve before synthesizing. `hint` points at how/where
 * to resolve it. */
export const SubProblem = Type.Object({
    text: Type.String({ minLength: 1 }),
    hint: Type.Optional(Type.String()),
})
export type SubProblem = Static<typeof SubProblem>

export const DecompositionMemoryMetadata = Type.Object({
    /** The class of question / task this scaffold breaks down. */
    goal: Type.String({ minLength: 1 }),
    /** When to reach for it — the trigger condition, in words. */
    whenToUse: Type.Optional(Type.String()),
    /** Ordered sub-problems to resolve before answering. */
    subProblems: Type.Array(SubProblem),
    /** How to combine the sub-answers into the final answer. */
    synthesis: Type.Optional(Type.String()),
})
export type DecompositionMemoryMetadata = Static<
    typeof DecompositionMemoryMetadata
>

/**
 * Render a decomposition template into the injectable `content` string. Pure
 * and deterministic; identical to the engine's `DecompositionMetadata::render`
 * so author-time and any later re-render agree.
 */
export function renderDecompositionContent(
    meta: DecompositionMemoryMetadata,
): string {
    const lines: string[] = [`Decomposition — ${meta.goal.trim()}`]

    if (meta.whenToUse && meta.whenToUse.trim()) {
        lines.push(`When: ${meta.whenToUse.trim()}`)
    }

    lines.push('Break it down:')
    meta.subProblems
        .filter((sp) => sp.text.trim())
        .forEach((sp, i) => {
            const hint = sp.hint && sp.hint.trim() ? ` (${sp.hint.trim()})` : ''
            lines.push(`${i + 1}. ${sp.text.trim()}${hint}`)
        })

    if (meta.synthesis && meta.synthesis.trim()) {
        lines.push(`Then: ${meta.synthesis.trim()}`)
    }

    return lines.join('\n')
}
