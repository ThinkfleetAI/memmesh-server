import { LearningRejectionReason } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'

import { buildLearningPrompt, parseLearning } from '../../../src/app/chatbot/agent-memory/agent-session-learning-service'

const GOOD_PROCEDURE = {
    goal: 'Add a new additive retrieval arm to hybrid search',
    whenToUse: 'When a class of question is retrievable by a signal dense search misses',
    steps: [
        { text: 'Add the columns to CANDIDATE_COLUMNS so every arm returns one shape' },
        {
            text: 'Append scope predicates with appendScopeAndStatus',
            pitfall: 'Numbering parameters by hand is how the $3 status bug hid for months',
        },
        { text: 'Fuse in rank space, never by writing into similarity' },
    ],
    failureModes: ['Blending into similarity is erased by the cross-encoder'],
}

const GOOD_FAILURE = {
    attempted: 'Deriving the knowledge graph from the spaCy dependency parse',
    whyItFailed: 'A parser only surfaces what is syntactically present, so facts came out as '
        + 'grammatical skeletons like "James give shot" rather than statements',
    insteadTry: 'Session-level LLM extraction, which reads the turns that supply the referent',
}

describe('parseLearning — untrusted model output, enforced policy', () => {
    it('accepts a well-formed procedure and failure', () => {
        const out = parseLearning(JSON.stringify({
            procedures: [GOOD_PROCEDURE],
            failures: [GOOD_FAILURE],
        }))
        expect(out.candidates).toHaveLength(2)
        expect(out.rejected).toHaveLength(0)
        expect(out.candidates.map((c) => c.kind).sort()).toEqual(['failure', 'procedure'])
        // `content` is the injectable text; the prompt hot path must never
        // have to read metadata to render one.
        for (const c of out.candidates) expect(c.content.length).toBeGreaterThan(0)
    })

    it('survives the wrappers models put around JSON', () => {
        const body = JSON.stringify({ procedures: [GOOD_PROCEDURE], failures: [] })
        expect(parseLearning('```json\n' + body + '\n```').candidates).toHaveLength(1)
        expect(parseLearning('Here is the result:\n' + body).candidates).toHaveLength(1)
        expect(parseLearning('').candidates).toHaveLength(0)
        expect(parseLearning('not json at all').candidates).toHaveLength(0)
        expect(parseLearning('{ broken json').candidates).toHaveLength(0)
    })

    it('applies the capture policy to the RENDERED text, not the goal', () => {
        // The disqualifying phrase is almost never in the title. A procedure
        // whose goal reads perfectly well but whose steps admit nothing worked
        // is exactly the artifact the policy exists to stop, and checking only
        // the goal would wave it straight through.
        const out = parseLearning(JSON.stringify({
            procedures: [{
                goal: 'Recover a stuck deployment',
                steps: [
                    { text: 'Bump the image tag and restart the pod' },
                    { text: 'Clear the CDN cache' },
                    { text: 'None of these worked, so check manually' },
                ],
            }],
            failures: [],
        }))
        expect(out.candidates).toHaveLength(0)
        expect(out.rejected).toHaveLength(1)
        expect(out.rejected[0].reason).toBe(LearningRejectionReason.UNRESOLVED_FAILURE)
        // The rejection carries what was proposed and what it died on, so a
        // mis-tuned rule is findable rather than merely suspected.
        expect(out.rejected[0].proposed).toContain('Bump the image tag')
        expect(out.rejected[0].evidence.length).toBeGreaterThan(0)
    })

    it('lets a FAILURE memory describe failure, but not condemn a tool', () => {
        const ok = parseLearning(JSON.stringify({ procedures: [], failures: [GOOD_FAILURE] }))
        expect(ok.candidates).toHaveLength(1)

        const condemns = parseLearning(JSON.stringify({
            procedures: [],
            failures: [{
                attempted: 'Using the dep-parse tool for graph building',
                whyItFailed: 'The dep-parse tool is broken and cannot be used for anything useful',
            }],
        }))
        expect(condemns.candidates).toHaveLength(0)
        expect(condemns.rejected[0].reason).toBe(LearningRejectionReason.NEGATIVE_TOOL_CLAIM)
    })

    it('drops malformed items silently but rejects policy violations loudly', () => {
        // The distinction matters for tuning: a malformed response is the
        // model failing to follow a schema, a rejection is the model proposing
        // something the policy refuses. Mixing them makes the rejection log
        // useless for deciding whether the RULES are wrong.
        const out = parseLearning(JSON.stringify({
            procedures: [
                { goal: 'A goal with no steps at all' },
                { steps: [{ text: 'A step with no goal' }] },
                GOOD_PROCEDURE,
            ],
            failures: [
                { attempted: 'Something with no stated mechanism' },
                GOOD_FAILURE,
            ],
        }))
        expect(out.candidates).toHaveLength(2)
        expect(out.rejected).toHaveLength(0)
    })

    it('bounds how much one session can write', () => {
        const many = Array.from({ length: 20 }, (_, i) => ({
            ...GOOD_PROCEDURE,
            goal: `${GOOD_PROCEDURE.goal} variant ${i}`,
        }))
        const out = parseLearning(JSON.stringify({ procedures: many, failures: [] }))
        expect(out.candidates.length).toBeLessThanOrEqual(6)
    })
})

describe('buildLearningPrompt', () => {
    it('carries the do-not-capture rules into the prompt', () => {
        // The policy is enforced in code, but asking is cheaper than
        // filtering — and the two must not drift.
        const p = buildLearningPrompt()
        expect(p).toContain('DO NOT capture')
        expect(p).toContain('Environment-dependent failures')
        expect(p).toContain('UNRESOLVED FAILURES WRITTEN UP AS METHOD')
        expect(p).toContain('procedures')
        expect(p).toContain('failures')
    })
})
