import { Static, Type } from '@sinclair/typebox'

/**
 * Verification-checklist memory — a memory-supplied critic.
 *
 * Procedures supply the approach and failures prune the dead ends; a checklist
 * catches the error *after* the work is done but *before* it ships. Retrieved
 * for a class of task, injected as explicit checks the model is expected to
 * verify against its own output. Doubles as a guardrail surface.
 *
 * Storage: a ClawdbotMemoryItem with type = CHECKLIST. Structured shape lives
 * on `metadata`; `content` holds the rendered, directly-injectable text
 * (renderChecklistContent), same contract as procedural memory.
 */

/** One check. `rationale` explains why it's on the list — the reason a check
 * exists is usually the thing that makes a model actually apply it. */
export const ChecklistCheck = Type.Object({
    text: Type.String({ minLength: 1 }),
    rationale: Type.Optional(Type.String()),
})
export type ChecklistCheck = Static<typeof ChecklistCheck>

export const ChecklistMemoryMetadata = Type.Object({
    /** What class of work this verifies. */
    purpose: Type.String({ minLength: 1 }),
    /** When to run it — the trigger condition, in words. */
    whenToUse: Type.Optional(Type.String()),
    /** The checks, in the order they should be applied. */
    checks: Type.Array(ChecklistCheck),
})
export type ChecklistMemoryMetadata = Static<typeof ChecklistMemoryMetadata>

/**
 * Render a checklist into the injectable `content` string. Pure and
 * deterministic so author-time and any later re-render agree.
 */
export function renderChecklistContent(meta: ChecklistMemoryMetadata): string {
    const lines: string[] = [`Verify: ${meta.purpose.trim()}`]

    if (meta.whenToUse && meta.whenToUse.trim()) {
        lines.push(`When: ${meta.whenToUse.trim()}`)
    }

    lines.push('Checks:')
    meta.checks.forEach((check, i) => {
        const why =
            check.rationale && check.rationale.trim()
                ? ` (because: ${check.rationale.trim()})`
                : ''
        lines.push(`${i + 1}. ${check.text.trim()}${why}`)
    })

    return lines.join('\n')
}
