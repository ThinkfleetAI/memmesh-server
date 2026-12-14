/**
 * HTTP source runner (P2, issue #212) — performs the fetch for a `type:'http'`
 * ConnectorSource and maps the response into memory (design-doc §11.4).
 *
 * Split for testability: `buildAuthHeaders` and `buildRequestUrl` are pure and
 * unit-tested; `runHttpSource` does the single network call and delegates
 * mapping to the pure engine. Credentials arrive already-decrypted as a
 * `ConnectorSecret` — the app_connection lookup/decrypt is a separate server
 * step, so this module stays free of DB/crypto deps and easy to test.
 */
import { ConnectorAuth, ConnectorSource, HttpRequestSpec, MappedMemory, mapPayloadToMemory, resolvePath } from './connector-source'

/** A resolved (decrypted) credential for a source. Shape mirrors app_connection value types. */
export type ConnectorSecret = {
    bearerToken?: string
    apiKey?: string
    username?: string
    password?: string
    accessToken?: string // oauth2 access token (refresh handled upstream)
}

/** Build request headers for the declared auth. api_key-in-query is applied by buildRequestUrl. */
export function buildAuthHeaders(auth: ConnectorAuth | undefined, secret: ConnectorSecret | undefined): Record<string, string> {
    const headers: Record<string, string> = {}
    if (!auth || auth.type === 'none') return headers
    switch (auth.type) {
        case 'bearer':
            if (secret?.bearerToken) headers['Authorization'] = `Bearer ${secret.bearerToken}`
            break
        case 'oauth2':
            if (secret?.accessToken) headers['Authorization'] = `Bearer ${secret.accessToken}`
            break
        case 'basic':
            if (secret?.username != null) {
                const b64 = Buffer.from(`${secret.username}:${secret.password ?? ''}`).toString('base64')
                headers['Authorization'] = `Basic ${b64}`
            }
            break
        case 'api_key':
            if (secret?.apiKey && auth.apiKeyIn !== 'query' && auth.apiKeyName) {
                headers[auth.apiKeyName] = secret.apiKey
            }
            break
    }
    return headers
}

/** Build the full URL: base + declared query + optional api-key-in-query + since-cursor. */
export function buildRequestUrl(
    request: HttpRequestSpec,
    auth: ConnectorAuth | undefined,
    secret: ConnectorSecret | undefined,
    sinceCursor?: string,
    refreshSinceParam?: string,
): string {
    const url = new URL(request.url)
    for (const [k, v] of Object.entries(request.query ?? {})) url.searchParams.set(k, v)
    if (auth?.type === 'api_key' && auth.apiKeyIn === 'query' && auth.apiKeyName && secret?.apiKey) {
        url.searchParams.set(auth.apiKeyName, secret.apiKey)
    }
    if (sinceCursor && refreshSinceParam) url.searchParams.set(refreshSinceParam, sinceCursor)
    return url.toString()
}

export type FetchLike = (url: string, init?: { method?: string, headers?: Record<string, string>, body?: string }) => Promise<{
    ok: boolean
    status: number
    json: () => Promise<unknown>
    text: () => Promise<string>
}>

/**
 * Fetch a single page from an http source and map it into memory. Returns the
 * mapped facts/observations plus a `nextCursor` (if pagination is declared and
 * the response carried one), so a caller can loop for full coverage.
 */
export async function runHttpSource(
    source: ConnectorSource,
    opts: { secret?: ConnectorSecret, sinceCursor?: string, fetchImpl?: FetchLike },
): Promise<MappedMemory & { nextCursor?: string }> {
    if (source.type !== 'http' || !source.request) {
        throw new Error('runHttpSource requires a type:"http" source with a request spec')
    }
    const doFetch: FetchLike = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike)
    const headers = { 'Accept': 'application/json', ...(source.request.headers ?? {}), ...buildAuthHeaders(source.auth, opts.secret) }
    const url = buildRequestUrl(source.request, source.auth, opts.secret, opts.sinceCursor, source.refresh?.sinceParam)
    const method = source.request.method ?? 'GET'
    const res = await doFetch(url, {
        method,
        headers,
        body: method !== 'GET' && source.request.body != null ? JSON.stringify(source.request.body) : undefined,
    })
    if (!res.ok) throw new Error(`http source ${url} → ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const payload = await res.json()
    const mapped = mapPayloadToMemory(source, payload)
    const pg = source.request.pagination
    const nextCursor = pg?.style === 'cursor' && pg.cursorPath
        ? (resolvePath(payload, pg.cursorPath) as string | undefined)
        : undefined
    return { ...mapped, nextCursor }
}
