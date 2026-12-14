import { describe, expect, it } from 'vitest'

import { resolveSubject } from '../../../src/app/chatbot/agent-memory/subject-inference'

describe('resolveSubject', () => {
    it('an explicit subject always wins, untouched', () => {
        const r = resolveSubject({
            explicit: { kind: 'Contact', externalId: 'Cust-XY-9912' },
            text: 'Melanie: I went camping last weekend',
            userId: 'user-1',
        })
        // Not lowercased, not re-derived from the far stronger speaker signal:
        // the caller owns its own id namespace and may be case-significant.
        expect(r).toEqual({
            subject: { kind: 'Contact', externalId: 'Cust-XY-9912' },
            origin: 'explicit',
            confidence: 1,
        })
    })

    it('a half-supplied explicit subject is not treated as explicit', () => {
        const r = resolveSubject({
            explicit: { kind: 'contact', externalId: '   ' },
            text: 'Melanie: I went camping last weekend',
        })
        expect(r?.origin).toBe('speaker-first-person')
    })

    it('a first-person turn under a speaker tag is confidently about the speaker', () => {
        const r = resolveSubject({ text: 'Melanie: I went camping last weekend' })
        expect(r).toEqual({
            subject: { kind: 'contact', externalId: 'melanie' },
            origin: 'speaker-first-person',
            confidence: 0.85,
        })
    })

    it('a third-person turn under a speaker tag anchors to the speaker, but hedged', () => {
        const r = resolveSubject({ text: 'Melanie: Oliver hid his bone in the slipper again' })
        expect(r?.subject).toEqual({ kind: 'contact', externalId: 'melanie' })
        expect(r?.origin).toBe('speaker')
        expect(r?.confidence).toBeLessThan(0.85)
    })

    it('treats "we"/"our" as shared, not as first-person singular', () => {
        // Same reasoning as first-person possessive resolution: "our anniversary"
        // belongs to two people, so it is not evidence the turn is about the
        // speaker alone. It still anchors to the speaker, just not confidently.
        const r = resolveSubject({ text: 'Melanie: we celebrated our anniversary in Split' })
        expect(r?.origin).toBe('speaker')
    })

    it('does not mistake a prose colon for a speaker tag', () => {
        const r = resolveSubject({ text: 'Note: I will redeploy the reranker tonight', userId: 'u-7' })
        expect(r?.origin).toBe('user')
        expect(r?.subject).toEqual({ kind: 'user', externalId: 'u-7' })
    })

    it('normalizes case and internal spacing so one person cannot become two subjects', () => {
        const a = resolveSubject({ text: 'Melanie Cross: I like abstract painting' })
        const b = resolveSubject({ text: 'MELANIE  CROSS: I like blue streaks' })
        expect(a?.subject.externalId).toBe('melanie cross')
        expect(b?.subject.externalId).toBe(a?.subject.externalId)
    })

    it('inherits the speaker parser\'s capitalisation guard', () => {
        // parseSpeaker requires a capitalised name, which is what stops it
        // firing on ordinary prose that happens to contain a colon. A
        // lowercase tag is therefore NOT a speaker, and inference falls
        // through to the writer rather than inventing a contact.
        const r = resolveSubject({ text: 'melanie: I like blue streaks', userId: 'u-3' })
        expect(r?.origin).toBe('user')
    })

    it('trusts a human-role userId more than an assistant-role one', () => {
        const human = resolveSubject({ text: 'no speaker tag here', role: 'user', userId: 'u-1' })
        const agent = resolveSubject({ text: 'no speaker tag here', role: 'assistant', userId: 'u-1' })
        expect(human!.confidence).toBeGreaterThan(agent!.confidence)
        // An assistant turn is written BY the agent and is rarely ABOUT it.
        expect(agent!.confidence).toBeLessThan(0.5)
    })

    it('returns null rather than inventing a subject when there is nothing to go on', () => {
        expect(resolveSubject({ text: 'the deploy finished' })).toBeNull()
        expect(resolveSubject({ text: '' })).toBeNull()
    })

    it('never throws on degenerate input', () => {
        expect(() => resolveSubject({ text: ':::' })).not.toThrow()
        expect(() => resolveSubject({ text: ':', userId: '' })).not.toThrow()
    })
})
