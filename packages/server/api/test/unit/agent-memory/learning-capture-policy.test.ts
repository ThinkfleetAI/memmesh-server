import {
    LearningRejectionReason,
    shouldCaptureLearning,
} from '@activepieces/shared'
import { describe, expect, it } from 'vitest'

/** Convenience: assert a candidate is refused for a specific reason. */
function rejects(text: string, reason: LearningRejectionReason, opts = {}): void {
    const v = shouldCaptureLearning(text, opts)
    expect(v.capture, `expected rejection: ${text}`).toBe(false)
    if (!v.capture) expect(v.reason, text).toBe(reason)
}

describe('shouldCaptureLearning — the rules that keep the learning loop honest', () => {
    it('captures a real, reusable procedure', () => {
        expect(shouldCaptureLearning(
            'To add a retrieval arm, extend CANDIDATE_COLUMNS first, then append the '
            + 'scope predicates via appendScopeAndStatus so parameter numbering cannot drift.',
        ).capture).toBe(true)

        expect(shouldCaptureLearning(
            'When the user asks for a migration, write the WHY into the migration file '
            + 'header — this repo reviews migrations by reading them, not by running them.',
        ).capture).toBe(true)
    })

    it('refuses environment-state failures', () => {
        // The user fixes these in a minute. As durable rules they outlive the
        // problem and keep shaping behaviour after the cause is gone.
        rejects(
            'The deployment script fails because kubectl is not installed on this machine.',
            LearningRejectionReason.ENVIRONMENT_DEPENDENT,
        )
        rejects(
            'Running the seed step gives "command not found" so seeding must be skipped.',
            LearningRejectionReason.ENVIRONMENT_DEPENDENT,
        )
        rejects(
            'Import fails with ModuleNotFoundError; the pipeline cannot be run this way.',
            LearningRejectionReason.ENVIRONMENT_DEPENDENT,
        )
    })

    it('refuses blanket negative claims about a tool', () => {
        // The most damaging thing an autonomous writer can store: phrased with
        // exactly the confidence that makes it look verified, and quoted back
        // by the agent against itself for months.
        rejects(
            'The browser tools do not work in this environment, so use curl instead.',
            LearningRejectionReason.NEGATIVE_TOOL_CLAIM,
        )
        rejects(
            'The export endpoint is broken and should not be relied on.',
            LearningRejectionReason.NEGATIVE_TOOL_CLAIM,
        )
        rejects(
            'You cannot use the terminal tool from inside execute_code.',
            LearningRejectionReason.NEGATIVE_TOOL_CLAIM,
        )
    })

    it('KEEPS a scoped mechanistic observation about the same tool', () => {
        // This is the distinction the whole rule rests on. "The endpoint
        // returns 409 when the digest matches" is exactly the kind of hard-won
        // detail the loop exists to capture; "the endpoint is broken" is the
        // kind that poisons it. A filter that cannot tell them apart is not
        // worth having, because it would reject the good half too.
        expect(shouldCaptureLearning(
            'The export endpoint returns 409 when the transcript digest already exists — '
            + 'treat that as success and do not retry the archive.',
        ).capture).toBe(true)

        expect(shouldCaptureLearning(
            'The rerank service returns null rather than throwing on timeout, so callers '
            + 'must handle a null score array instead of relying on a catch block.',
        ).capture).toBe(true)
    })

    it('refuses an unresolved failure dressed up as a method', () => {
        // The expensive one. An untested chain of failures presented as
        // guidance a future session will trust and repeat — wasting the same
        // afternoon twice, and looking authoritative while it does it.
        rejects(
            'To fix the failing deploy, bump the tag, restart the pod, and clear the cache. '
            + 'None of these worked, so check manually.',
            LearningRejectionReason.UNRESOLVED_FAILURE,
        )
        rejects(
            'Tried three approaches to the migration ordering problem and could not get it '
            + 'to work; the schema remains unresolved.',
            LearningRejectionReason.UNRESOLVED_FAILURE,
        )
    })

    it('allows failure language in an explicit FAILURE memory', () => {
        // A FAILURE-typed memory exists to record a dead end. Rejecting it for
        // containing failure language would make the type unwritable — but the
        // rules that matter stay on.
        expect(shouldCaptureLearning(
            'Tried deriving the graph from the spaCy dependency parse. Nothing worked: the '
            + 'facts read "James give shot" — grammatical skeletons, not statements. '
            + 'Instead use session-level LLM extraction.',
            { isFailureMemory: true },
        ).capture).toBe(true)

        // Still refused for a failure memory: this is a verdict on a TOOL, not
        // a dead-end APPROACH, which is the line the type is drawn on.
        rejects(
            'The dep-parse tool is broken and cannot be used for graph building.',
            LearningRejectionReason.NEGATIVE_TOOL_CLAIM,
            { isFailureMemory: true },
        )
        // And still refused: an environment artifact is not a dead end either.
        rejects(
            'Graph building fails because spacy is not installed in this image.',
            LearningRejectionReason.ENVIRONMENT_DEPENDENT,
            { isFailureMemory: true },
        )
    })

    it('refuses transient errors that resolved on retry', () => {
        rejects(
            'The embedding call failed the first time but worked on a retry, so the '
            + 'embed service should be treated as unavailable during cold start.',
            LearningRejectionReason.TRANSIENT,
        )
    })

    it('refuses one-off task narratives and anything too thin to reuse', () => {
        rejects(
            'How to fix PR #4471 — read the diff, apply the suggested change, push.',
            LearningRejectionReason.ONE_OFF_NARRATIVE,
        )
        rejects('use pnpm', LearningRejectionReason.ONE_OFF_NARRATIVE)
        rejects('', LearningRejectionReason.ONE_OFF_NARRATIVE)
    })

    it('reports the phrase it refused on, not just a verdict', () => {
        // A silent drop is indistinguishable from a model that proposed
        // nothing. The evidence string is what makes a mis-tuned rule findable
        // instead of merely suspected.
        const v = shouldCaptureLearning('The browser tools do not work here.')
        expect(v.capture).toBe(false)
        if (!v.capture) {
            expect(v.evidence.length).toBeGreaterThan(0)
            expect(v.evidence.toLowerCase()).toContain('do not work')
        }
    })
})
