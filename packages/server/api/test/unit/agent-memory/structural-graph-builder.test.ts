import { describe, it, expect } from 'vitest'

import { mapCompanyFact } from '../../../src/app/chatbot/agent-memory/structural-graph-builder'

const item = (metadata: Record<string, unknown>) => ({ metadata })

describe('mapCompanyFact — structural SEC recognizer', () => {
    it('maps a well-formed SEC company fact', () => {
        const out = mapCompanyFact(item({
            subject: { kind: 'company', externalId: 'BRC' },
            company: 'BRADY CORP',
            ticker: 'BRC',
            cik: '0000746598',
            concept: 'Net Income',
            fiscalYear: 2025,
            value: 189_260_000,
            unit: 'money',
            form: '10-K',
            periodEnd: '2025-07-31',
        }))
        expect(out).not.toBeNull()
        expect(out!.company).toEqual({ name: 'BRADY CORP', ticker: 'BRC', cik: '0000746598' })
        expect(out!.concept).toBe('Net Income')
        expect(out!.fiscalYear).toBe(2025)
        expect(out!.value).toBe(189_260_000)
    })

    it('falls back to ticker for company name when name is missing', () => {
        const out = mapCompanyFact(item({
            subject: { kind: 'company', externalId: 'BRC' },
            ticker: 'BRC',
            cik: '0000746598',
            concept: 'Revenue',
        }))
        expect(out!.company.name).toBe('BRC')
    })

    it('uses subject.externalId as ticker when ticker field is absent', () => {
        const out = mapCompanyFact(item({
            subject: { kind: 'company', externalId: 'BRC' },
            cik: '0000746598',
            concept: 'Revenue',
        }))
        expect(out!.company.ticker).toBe('BRC')
    })

    it('returns null when the subject is not a company', () => {
        expect(mapCompanyFact(item({ subject: { kind: 'drug', externalId: 'aspirin' }, cik: 'x', concept: 'y' }))).toBeNull()
    })

    it('returns null without a canonical id (cik)', () => {
        expect(mapCompanyFact(item({ subject: { kind: 'company', externalId: 'BRC' }, ticker: 'BRC', concept: 'Revenue' }))).toBeNull()
    })

    it('returns null without a concept', () => {
        expect(mapCompanyFact(item({ subject: { kind: 'company', externalId: 'BRC' }, ticker: 'BRC', cik: '0000746598' }))).toBeNull()
    })

    it('returns null for empty metadata (non-structural item)', () => {
        expect(mapCompanyFact(item({}))).toBeNull()
    })
})
