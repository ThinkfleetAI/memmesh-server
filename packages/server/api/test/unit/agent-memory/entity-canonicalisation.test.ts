import { describe, it, expect } from 'vitest'

import { canonicaliseEntityName } from '../../../src/app/chatbot/agent-memory/memory-graph-service'

describe('canonicaliseEntityName — date prefixes', () => {
    // The bug this exists for: ingest prefixes memory text with the
    // conversation date, the extractor reads that text, and every date becomes
    // a DIFFERENT canonical entity. Measured on the LOCOMO QA corpus: "John"
    // was ~90 per-date entities with no undated node at all.
    it('strips a bracketed ISO date so every mention collapses to one subject', () => {
        expect(canonicaliseEntityName('[2023-01-20] Gina')).toBe('Gina')
        expect(canonicaliseEntityName('[2023-01-29] Gina')).toBe('Gina')
        expect(canonicaliseEntityName('[2024-11-02]John')).toBe('John')
    })

    it('strips a bare leading ISO date and any separator that follows it', () => {
        expect(canonicaliseEntityName('2023-05-11 Melanie')).toBe('Melanie')
        expect(canonicaliseEntityName('2023-05-11 - Melanie')).toBe('Melanie')
        expect(canonicaliseEntityName('2023-05-11: Melanie')).toBe('Melanie')
    })

    it('handles a bracketed stamp carrying a time as well as a date', () => {
        expect(canonicaliseEntityName('[2023-05-11 15:14:00] Calvin')).toBe('Calvin')
    })

    it('leaves a date that is genuinely part of the name alone', () => {
        // Only a LEADING date is ingest noise. "Q1 2024 Planning" is a name.
        expect(canonicaliseEntityName('Q1 2024 Planning')).toBe('Q1 2024 Planning')
        expect(canonicaliseEntityName('Project 2023-01-20 Retro'))
            .toBe('Project 2023-01-20 Retro')
    })
})

describe('canonicaliseEntityName — junk', () => {
    // 22% of the QA entity catalogue was this. Each one is a row, a billable
    // "subject", and — worst — a candidate the resolver can match against.
    it('rejects names with no letters at all', () => {
        for (const junk of ['_______', '[]', '{', '0', '(0123456789)', '***', '   ']) {
            expect(canonicaliseEntityName(junk)).toBeNull()
        }
    })

    it('rejects empty and nullish input rather than creating a blank subject', () => {
        expect(canonicaliseEntityName('')).toBeNull()
        expect(canonicaliseEntityName(null)).toBeNull()
        expect(canonicaliseEntityName(undefined)).toBeNull()
    })

    it('rejects a bare date, which carries no entity once the stamp is stripped', () => {
        expect(canonicaliseEntityName('[2023-01-20]')).toBeNull()
        expect(canonicaliseEntityName('2023-01-20')).toBeNull()
    })

    it('strips zero-width characters that make identical names compare unequal', () => {
        expect(canonicaliseEntityName('Gina\u200B')).toBe('Gina')
        expect(canonicaliseEntityName('\uFEFFGina')).toBe('Gina')
        expect(canonicaliseEntityName('\u200B')).toBeNull()
    })
})

describe('canonicaliseEntityName — preserves identity', () => {
    // Deliberately conservative. Lowercasing, singularising or fuzzy-merging
    // CHANGE identity and belong in an explicit consolidation pass with review,
    // not in a silent write-path normaliser.
    it('does not change case', () => {
        expect(canonicaliseEntityName('NASA')).toBe('NASA')
        expect(canonicaliseEntityName('iPhone')).toBe('iPhone')
    })

    it('keeps punctuation that is inside the name', () => {
        expect(canonicaliseEntityName('Smith & Co.')).toBe('Smith & Co')
        expect(canonicaliseEntityName("Gina's Studio")).toBe("Gina's Studio")
        expect(canonicaliseEntityName('AT&T')).toBe('AT&T')
    })

    it('collapses internal whitespace and trims the edges', () => {
        expect(canonicaliseEntityName('  West   County  ')).toBe('West County')
    })

    it('is idempotent — running it twice changes nothing', () => {
        const once = canonicaliseEntityName('[2023-01-20] Gina')
        expect(canonicaliseEntityName(once)).toBe(once)
    })
})
