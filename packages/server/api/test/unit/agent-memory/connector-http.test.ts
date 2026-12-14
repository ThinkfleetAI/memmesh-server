import { describe, it, expect } from 'vitest'

import { buildAuthHeaders, buildRequestUrl, runHttpSource, FetchLike } from '../../../src/app/chatbot/agent-memory/connector-http'
import { ConnectorSource } from '../../../src/app/chatbot/agent-memory/connector-source'

describe('buildAuthHeaders', () => {
    it('bearer', () => {
        expect(buildAuthHeaders({ type: 'bearer' }, { bearerToken: 'abc' })).toEqual({ Authorization: 'Bearer abc' })
    })
    it('oauth2 uses access token', () => {
        expect(buildAuthHeaders({ type: 'oauth2' }, { accessToken: 'tok' })).toEqual({ Authorization: 'Bearer tok' })
    })
    it('basic base64-encodes user:pass', () => {
        const h = buildAuthHeaders({ type: 'basic' }, { username: 'u', password: 'p' })
        expect(h.Authorization).toBe('Basic ' + Buffer.from('u:p').toString('base64'))
    })
    it('api_key in header', () => {
        expect(buildAuthHeaders({ type: 'api_key', apiKeyIn: 'header', apiKeyName: 'X-Key' }, { apiKey: 'k' })).toEqual({ 'X-Key': 'k' })
    })
    it('api_key in query is NOT a header', () => {
        expect(buildAuthHeaders({ type: 'api_key', apiKeyIn: 'query', apiKeyName: 'token' }, { apiKey: 'k' })).toEqual({})
    })
    it('none / missing secret → empty', () => {
        expect(buildAuthHeaders({ type: 'none' }, undefined)).toEqual({})
        expect(buildAuthHeaders({ type: 'bearer' }, undefined)).toEqual({})
    })
})

describe('buildRequestUrl', () => {
    const req = { url: 'https://api.x.com/v1/bars', query: { symbol: 'AAPL' } }
    it('merges declared query params', () => {
        expect(buildRequestUrl(req, undefined, undefined)).toBe('https://api.x.com/v1/bars?symbol=AAPL')
    })
    it('adds api_key in query when declared', () => {
        const u = buildRequestUrl(req, { type: 'api_key', apiKeyIn: 'query', apiKeyName: 'token' }, { apiKey: 'K' })
        expect(u).toContain('token=K')
        expect(u).toContain('symbol=AAPL')
    })
    it('adds since-cursor under the refresh param', () => {
        const u = buildRequestUrl(req, undefined, undefined, '2026-07-21', 'since')
        expect(u).toContain('since=2026-07-21')
    })
})

describe('runHttpSource', () => {
    const source: ConnectorSource = {
        type: 'http',
        auth: { type: 'bearer' },
        request: { url: 'https://api.x.com/bars', pagination: { style: 'cursor', cursorPath: 'next' } },
        map: {
            itemsPath: 'data',
            observation: { subjectKind: 'company', subjectExternalIdPath: 'sym', attributeKey: 'close', valuePath: 'c' },
        },
    }
    it('fetches, maps, and returns nextCursor', async () => {
        let seenUrl = ''
        let seenAuth = ''
        const fetchImpl: FetchLike = async (url, init) => {
            seenUrl = url; seenAuth = init?.headers?.Authorization ?? ''
            return { ok: true, status: 200, json: async () => ({ data: [{ sym: 'AAPL', c: 227.5 }], next: 'cursor2' }), text: async () => '' }
        }
        const out = await runHttpSource(source, { secret: { bearerToken: 'T' }, fetchImpl })
        expect(seenUrl).toBe('https://api.x.com/bars')
        expect(seenAuth).toBe('Bearer T')
        expect(out.observations).toHaveLength(1)
        expect(out.observations[0].valueNumeric).toBe(227.5)
        expect(out.nextCursor).toBe('cursor2')
    })
    it('throws on a non-ok response', async () => {
        const fetchImpl: FetchLike = async () => ({ ok: false, status: 429, json: async () => ({}), text: async () => 'rate limited' })
        await expect(runHttpSource(source, { fetchImpl })).rejects.toThrow(/429/)
    })
    it('rejects a non-http source', async () => {
        await expect(runHttpSource({ type: 'mcp', map: {} } as ConnectorSource, {})).rejects.toThrow(/type:"http"/)
    })
})
