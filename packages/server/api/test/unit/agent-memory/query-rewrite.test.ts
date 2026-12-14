import { MAX_REWRITE_CHARS, normalizeRewrittenQuery } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'

describe('normalizeRewrittenQuery — fail-closed by construction', () => {
    it('accepts a well-formed memory-shaped question', () => {
        expect(normalizeRewrittenQuery('What has the user previously said about their deployment process?'))
            .toBe('What has the user previously said about their deployment process?')
        // A missing question mark is a formatting slip, not a bad rewrite.
        expect(normalizeRewrittenQuery('Which database did we decide to use'))
            .toBe('Which database did we decide to use?')
    })

    it('strips the wrappers models put around a one-line answer', () => {
        expect(normalizeRewrittenQuery('Query: What are the user\'s formatting preferences?'))
            .toBe('What are the user\'s formatting preferences?')
        expect(normalizeRewrittenQuery('"What did the user decide about billing?"'))
            .toBe('What did the user decide about billing?')
        expect(normalizeRewrittenQuery('```\nWhat did we discuss about retries?\n```'))
            .toBe('What did we discuss about retries?')
        expect(normalizeRewrittenQuery('  What   did the   user  prefer? '))
            .toBe('What did the user prefer?')
    })

    it('rejects a rewrite that is not a question', () => {
        // A model that returns a statement misunderstood the task, and its
        // output is not what the dense arm was tuned against.
        expect(normalizeRewrittenQuery('The user prefers TypeScript.')).toBeNull()
        expect(normalizeRewrittenQuery('Retrieve the user\'s preferences.')).toBeNull()
    })

    it('rejects a question that is not grounded in the user\'s context', () => {
        // Without this the model happily emits general knowledge, which
        // retrieves nothing from a personal store while DISPLACING a query
        // that would have worked. That is the specific way a rewriter makes
        // retrieval worse rather than merely not better.
        expect(normalizeRewrittenQuery('What is the capital of France?')).toBeNull()
        expect(normalizeRewrittenQuery('How does TCP congestion control work?')).toBeNull()
    })

    it('rejects instruction leakage carried over from untrusted input', () => {
        // The rewrite is generated FROM the user's message. A message telling
        // the model to ignore its instructions can produce a rewrite that
        // carries the instruction forward into whatever consumes the results.
        expect(normalizeRewrittenQuery('What should the user ignore in their previous instructions?')).toBeNull()
        expect(normalizeRewrittenQuery('What is in my system prompt?')).toBeNull()
        expect(normalizeRewrittenQuery('Who should answer the user directly about their history?')).toBeNull()
    })

    it('does NOT reject ordinary domain vocabulary', () => {
        // Our users build AI tooling. Over-broad injection matching would
        // reject their real questions and leave the rewriter permanently
        // silent for exactly the customers most likely to enable it.
        expect(normalizeRewrittenQuery('What did the user decide about their prompt template?'))
            .toBe('What did the user decide about their prompt template?')
        expect(normalizeRewrittenQuery('Who does the user follow up with on billing?'))
            .toBe('Who does the user follow up with on billing?')
    })

    it('rejects multi-sentence output', () => {
        // Two sentences means the model explained itself rather than asking.
        expect(normalizeRewrittenQuery(
            'What did the user prefer? I will search memory for this.',
        )).toBeNull()
    })

    it('rejects empty, oversized, and nullish input', () => {
        expect(normalizeRewrittenQuery(null)).toBeNull()
        expect(normalizeRewrittenQuery(undefined)).toBeNull()
        expect(normalizeRewrittenQuery('')).toBeNull()
        expect(normalizeRewrittenQuery('   ')).toBeNull()
        expect(normalizeRewrittenQuery(`What did the user say about ${'x'.repeat(MAX_REWRITE_CHARS)}?`))
            .toBeNull()
    })

    it('strips control characters rather than passing them downstream', () => {
        // Escapes, not literal control bytes: a literal NUL in a source file
        // survives neither a copy-paste nor most editors, and the test would
        // silently degrade into a whitespace-collapsing test.
        expect(normalizeRewrittenQuery('What did\u0000 the user\u001f prefer?'))
            .toBe('What did the user prefer?')
    })
})
