import { Static, Type } from '@sinclair/typebox'

/**
 * Failure / negative-example memory — "we tried this here and it didn't work."
 *
 * The counterpart to procedural memory. A procedure supplies the approach; a
 * failure memory *prunes* it — it stops the model re-walking a dead end that
 * this team has already walked. Memory today is almost entirely positive
 * examples, so the search tree only ever gets wider.
 *
 * Storage: a ClawdbotMemoryItem with type = FAILURE. Structured shape lives on
 * `metadata`; `content` holds the rendered, directly-injectable text
 * (renderFailureContent) so the prompt hot-path never reads metadata — the same
 * contract procedural memory uses.
 */

export const FailureMemoryMetadata = Type.Object({
    /** The approach that was tried and did not work. */
    attempted: Type.String({ minLength: 1 }),
    /** Why it failed — the actual mechanism, not just "it broke". */
    whyItFailed: Type.String({ minLength: 1 }),
    /** When this dead end is a live risk — the trigger condition, in words. */
    whenToUse: Type.Optional(Type.String()),
    /** The approach that DID work, when known. A pruned branch plus a pointer
     * to the live one is far more useful than the prune alone. */
    insteadTry: Type.Optional(Type.String()),
})
export type FailureMemoryMetadata = Static<typeof FailureMemoryMetadata>

/**
 * Render a failure into the injectable `content` string. Pure and deterministic
 * so author-time and any later re-render agree.
 *
 * Phrased as a warning rather than a fact on purpose: the model should read it
 * as "do not go here", not as a neutral statement about the world.
 */
export function renderFailureContent(meta: FailureMemoryMetadata): string {
    const lines: string[] = [`Don't: ${meta.attempted.trim()}`]

    if (meta.whenToUse && meta.whenToUse.trim()) {
        lines.push(`When: ${meta.whenToUse.trim()}`)
    }

    lines.push(`Why it fails: ${meta.whyItFailed.trim()}`)

    if (meta.insteadTry && meta.insteadTry.trim()) {
        lines.push(`Instead: ${meta.insteadTry.trim()}`)
    }

    return lines.join('\n')
}
