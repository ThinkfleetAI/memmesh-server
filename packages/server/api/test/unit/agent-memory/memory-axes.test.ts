import { describe, expect, it } from 'vitest'

import { deriveSessionKey, parseSpeaker } from '../../../src/app/chatbot/agent-memory/memory-axes'

describe('parseSpeaker — the axis we already had and discarded', () => {
    it('sees past our own date stamp on stored content', () => {
        // `annotateRelativeDates` prefixes stored content with the event date,
        // and every rule in parseSpeaker anchors the name to the start of the
        // string — so the prefix defeated all of them. create() never noticed
        // because it parses the raw request BEFORE annotating; anything reading
        // a stored memory got null.
        //
        // Measured on a live QA write: the row read speaker=null while depSp
        // correctly held ["caroline|go"] — the parser knew the speaker and the
        // column did not.
        expect(parseSpeaker('[2023-05-08] Caroline: I went to a support group'))
            .toBe('Caroline')
        expect(parseSpeaker('[2023-05-08]John: no space after the stamp')).toBe('John')
        expect(parseSpeaker('[2023-05-08] Mary Anne: we went hiking')).toBe('Mary Anne')
        // The stamp alone must not invent a speaker, and a non-date bracket
        // must still be treated as prose rather than skipped.
        expect(parseSpeaker('[2023-05-08] ')).toBeNull()
        expect(parseSpeaker('[not-a-date] Caroline: hello')).toBeNull()
    })

    it('reads the speaker off a stored turn', () => {
        expect(parseSpeaker('John: I\'ve been playing for a month now')).toBe('John')
        expect(parseSpeaker('James: Hey John, long time no talk!')).toBe('James')
        expect(parseSpeaker('Mary Anne: we went hiking')).toBe('Mary Anne')
    })

    // A false positive writes a wrong speaker onto a memory and makes
    // "everything X said" quietly incorrect — worse than leaving it unset.
    it('does not treat a mid-sentence colon as a speaker', () => {
        expect(parseSpeaker('I told him: stop doing that.')).toBeNull()
        expect(parseSpeaker('It was great. Here: take it')).toBeNull()
    })

    it('rejects labels that are not names', () => {
        for (const s of ['Note: remember the milk', 'Warning: low battery',
            'Summary: he left', 'TODO: fix this']) {
            expect(parseSpeaker(s), s).toBeNull()
        }
    })

    it('rejects a sentence masquerading as a speaker', () => {
        expect(parseSpeaker('The thing about all of this is that we never asked: why')).toBeNull()
    })

    it('handles content with no speaker at all', () => {
        expect(parseSpeaker('The quarterly report was filed late.')).toBeNull()
        expect(parseSpeaker('')).toBeNull()
        expect(parseSpeaker(null)).toBeNull()
        expect(parseSpeaker(undefined)).toBeNull()
    })
})

describe('deriveSessionKey', () => {
    // A supplied key is authoritative: the caller knows the real session
    // boundary, the date is only a proxy for it.
    it('prefers a supplied key over the derived one', () => {
        expect(deriveSessionKey({ supplied: 'sess_abc', validFrom: '2022-03-27T00:00:00Z' }))
            .toBe('sess_abc')
    })

    it('derives a date-grained key when none is supplied', () => {
        expect(deriveSessionKey({ validFrom: '2022-03-27T14:32:00Z' })).toBe('d:2022-03-27')
    })

    // Full-timestamp grain would put every turn in a session of its own, which
    // is the same as having no session axis.
    it('groups turns from the same day into one session', () => {
        const a = deriveSessionKey({ validFrom: '2022-03-27T09:00:00Z' })
        const b = deriveSessionKey({ validFrom: '2022-03-27T21:45:00Z' })
        expect(a).toBe(b)
    })

    it('returns null rather than inventing a session', () => {
        expect(deriveSessionKey({})).toBeNull()
        expect(deriveSessionKey({ validFrom: null })).toBeNull()
        expect(deriveSessionKey({ validFrom: 'not a date' })).toBeNull()
    })
})
