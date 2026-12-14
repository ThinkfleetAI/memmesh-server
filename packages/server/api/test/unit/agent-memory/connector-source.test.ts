import { describe, it, expect } from 'vitest'
import { MemoryItemType } from '@activepieces/shared'

import {
    resolvePath,
    renderTemplate,
    mapPayloadToMemory,
    ConnectorSource,
} from '../../../src/app/chatbot/agent-memory/connector-source'

describe('resolvePath — dot/bracket subset', () => {
    const obj = { data: { items: [{ ticker: 'AAPL', px: 227.5 }, { ticker: 'MSFT' }] }, n: 3 }
    it('resolves nested + array index', () => {
        expect(resolvePath(obj, 'data.items[0].ticker')).toBe('AAPL')
        expect(resolvePath(obj, 'data.items[1].ticker')).toBe('MSFT')
        expect(resolvePath(obj, 'n')).toBe(3)
    })
    it('returns undefined on any miss', () => {
        expect(resolvePath(obj, 'data.items[9].ticker')).toBeUndefined()
        expect(resolvePath(obj, 'nope.deep.path')).toBeUndefined()
    })
    it('empty path returns the object itself', () => {
        expect(resolvePath(obj, '')).toBe(obj)
    })
})

describe('renderTemplate', () => {
    it('substitutes resolved paths, blanks misses', () => {
        const rec = { name: 'BRADY CORP', ticker: 'BRC', fy: 2025 }
        expect(renderTemplate('{name} ({ticker}) FY{fy}', rec)).toBe('BRADY CORP (BRC) FY2025')
        expect(renderTemplate('{missing}x', rec)).toBe('x')
    })
})

describe('mapPayloadToMemory — facts', () => {
    const source: ConnectorSource = {
        type: 'http',
        map: {
            itemsPath: 'results',
            fact: {
                subjectKind: 'company',
                subjectExternalIdPath: 'ticker',
                contentTemplate: '{name} ({ticker}) — close {close}',
                category: 'market',
                importance: 6,
                metadataPaths: { close: 'close', ticker: 'ticker' },
                validFromPath: 'date',
            },
        },
    }
    it('maps each record to a fact with subject + metadata + validFrom', () => {
        const out = mapPayloadToMemory(source, {
            results: [
                { name: 'Apple', ticker: 'AAPL', close: 227.5, date: '2026-07-21T00:00:00.000Z' },
                { name: 'Microsoft', ticker: 'MSFT', close: 500.1, date: '2026-07-21T00:00:00.000Z' },
            ],
        })
        expect(out.facts).toHaveLength(2)
        expect(out.facts[0]).toMatchObject({
            type: MemoryItemType.FACT,
            content: 'Apple (AAPL) — close 227.5',
            category: 'market',
            importance: 6,
            validFrom: '2026-07-21T00:00:00.000Z',
            metadata: { subject: { kind: 'company', externalId: 'AAPL' }, close: 227.5, ticker: 'AAPL' },
        })
        expect(out.observations).toHaveLength(0)
    })
    it('skips records missing subject id or content, never throws', () => {
        const out = mapPayloadToMemory(source, { results: [{ name: 'NoTicker', close: 1 }, { ticker: 'OK', name: 'Ok', close: 2 }] })
        expect(out.facts).toHaveLength(1)
        expect(out.facts[0].metadata.subject).toEqual({ kind: 'company', externalId: 'OK' })
    })
    it('treats a non-array payload as a single record when itemsPath is absent', () => {
        const single: ConnectorSource = { type: 'http', map: { fact: { subjectKind: 'company', subjectExternalIdPath: 'sym', contentTemplate: '{sym}: {price}' } } }
        const out = mapPayloadToMemory(single, { sym: 'IBM', price: 210 })
        expect(out.facts).toHaveLength(1)
        expect(out.facts[0].content).toBe('IBM: 210')
    })
})

describe('mapPayloadToMemory — observations (numeric time-series for predict)', () => {
    const source: ConnectorSource = {
        type: 'http',
        map: {
            itemsPath: 'bars',
            observation: {
                subjectKind: 'company',
                subjectExternalIdPath: 'sym',
                attributeKey: 'close',
                valuePath: 'c',
                observedAtPath: 't',
            },
        },
    }
    it('maps numeric observations and coerces numeric strings', () => {
        const out = mapPayloadToMemory(source, { bars: [{ sym: 'AAPL', c: 227.5, t: '2026-07-21' }, { sym: 'AAPL', c: '228.9', t: '2026-07-22' }] })
        expect(out.observations).toHaveLength(2)
        expect(out.observations[0]).toEqual({ subjectKind: 'company', subjectExternalId: 'AAPL', attributeKey: 'close', valueNumeric: 227.5, observedAt: '2026-07-21' })
        expect(out.observations[1].valueNumeric).toBe(228.9)
    })
    it('skips non-numeric values', () => {
        const out = mapPayloadToMemory(source, { bars: [{ sym: 'AAPL', c: 'N/A', t: 'x' }, { sym: 'AAPL', c: 10, t: 'y' }] })
        expect(out.observations).toHaveLength(1)
        expect(out.observations[0].valueNumeric).toBe(10)
    })
})

describe('mapPayloadToMemory — both fact and observation from one record', () => {
    it('emits a fact and an observation together', () => {
        const source: ConnectorSource = {
            type: 'http',
            map: {
                fact: { subjectKind: 'company', subjectExternalIdPath: 'sym', contentTemplate: '{sym} close {c}' },
                observation: { subjectKind: 'company', subjectExternalIdPath: 'sym', attributeKey: 'close', valuePath: 'c' },
            },
        }
        const out = mapPayloadToMemory(source, { sym: 'AAPL', c: 227.5 })
        expect(out.facts).toHaveLength(1)
        expect(out.observations).toHaveLength(1)
    })
})
