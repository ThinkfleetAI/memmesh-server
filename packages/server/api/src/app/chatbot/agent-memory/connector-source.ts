/**
 * Declarative connector sources (P2, issue #212) — the live-brain ingestion model
 * from design-doc §11.4. A developer declares an `http` or `mcp` source: where to
 * fetch, how to authenticate, and how to MAP the response into memory. No visual
 * canvas — pure config. This module is the reusable, side-effect-free CORE: the
 * spec types + the response→memory mapping engine. The HTTP/MCP fetchers,
 * app_connection auth resolution, scheduling, and budget caps compose on top.
 *
 * Path syntax: a dependency-free dot/bracket subset (`data.items[0].ticker`).
 * JMESPath (the design's target) is a drop-in upgrade for `resolvePath` once the
 * dependency is added — the mapping shape does not change.
 */
import { MemoryItemType, MemoryScope } from '@activepieces/shared'

export type ConnectorAuthType = 'none' | 'bearer' | 'api_key' | 'basic' | 'oauth2'

export type ConnectorAuth = {
    type: ConnectorAuthType
    /** app_connection id holding the (encrypted) credential. Resolved at fetch time. */
    connectionId?: string
    /** For api_key: where to place it (header name or query param). */
    apiKeyIn?: 'header' | 'query'
    apiKeyName?: string
}

export type ConnectorRefresh = {
    cadence: 'realtime' | 'periodic' | 'on_demand'
    /** Request param that carries a since-cursor for incremental deltas. */
    sinceParam?: string
}

export type HttpRequestSpec = {
    url: string
    method?: 'GET' | 'POST' | 'PUT'
    query?: Record<string, string>
    headers?: Record<string, string>
    body?: unknown
    pagination?: { style: 'cursor' | 'offset' | 'page', cursorPath?: string, param?: string }
}

export type McpCallSpec = {
    server: { url: string, auth?: ConnectorAuth }
    tool: { name: string, args?: Record<string, unknown> }
}

/** Map one record → a fact memory item. Paths resolve against the record. */
export type FactMapping = {
    type?: MemoryItemType
    subjectKind: string
    subjectExternalIdPath: string
    /** Template over paths, e.g. "{name} ({ticker}) — {metric}: {value}". */
    contentTemplate: string
    category?: string
    importance?: number
    /** metadata key → path in the record. */
    metadataPaths?: Record<string, string>
    validFromPath?: string
}

/** Map one record → a numeric typed observation (feeds predict/behaviors). */
export type ObservationMapping = {
    subjectKind: string
    subjectExternalIdPath: string
    attributeKey: string
    valuePath: string
    observedAtPath?: string
}

export type MemoryMapping = {
    /** Path to the array of records in the payload; omit to treat payload as one record. */
    itemsPath?: string
    fact?: FactMapping
    observation?: ObservationMapping
}

export type ConnectorSource = {
    type: 'http' | 'mcp'
    auth?: ConnectorAuth
    refresh?: ConnectorRefresh
    request?: HttpRequestSpec   // type: 'http'
    call?: McpCallSpec          // type: 'mcp'
    map: MemoryMapping
}

// ── Mapping output (aligned with CreateMemoryItemRequest + typed observation) ──

export type MappedFact = {
    type: MemoryItemType
    content: string
    category?: string
    importance?: number
    scope: MemoryScope
    validFrom?: string
    metadata: Record<string, unknown>
}

export type MappedObservation = {
    subjectKind: string
    subjectExternalId: string
    attributeKey: string
    valueNumeric: number
    observedAt?: string
}

export type MappedMemory = { facts: MappedFact[], observations: MappedObservation[] }

/**
 * Resolve a dot/bracket path against an object. Dependency-free subset of
 * JMESPath: `a.b`, `a.b[0]`, `items[2].name`. Returns undefined on any miss.
 */
export function resolvePath(obj: unknown, path: string): unknown {
    if (!path) return obj
    // Normalize `a[0].b` → `a.0.b`, then split on dots.
    const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter((p) => p.length > 0)
    let cur: unknown = obj
    for (const part of parts) {
        if (cur == null || typeof cur !== 'object') return undefined
        cur = (cur as Record<string, unknown>)[part]
    }
    return cur
}

/** Render "{path} literal {other.path}" by resolving each {…} against the record. */
export function renderTemplate(template: string, record: unknown): string {
    return template.replace(/\{([^{}]+)\}/g, (_m, p) => {
        const v = resolvePath(record, p.trim())
        return v == null ? '' : String(v)
    })
}

function asNumber(v: unknown): number | undefined {
    if (typeof v === 'number' && Number.isFinite(v)) return v
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
    return undefined
}

function toStr(v: unknown): string | undefined {
    return v == null ? undefined : String(v)
}

/**
 * Map a fetched payload into memory items per the source's mapping. Pure — no
 * network, no writes. A record yields a fact and/or an observation depending on
 * which mappings are declared. Records missing a required field are skipped, not
 * fatal (mirrors the seed adapters: one bad row never aborts a run).
 */
export function mapPayloadToMemory(source: ConnectorSource, payload: unknown): MappedMemory {
    const { map } = source
    const raw = map.itemsPath ? resolvePath(payload, map.itemsPath) : payload
    const records: unknown[] = Array.isArray(raw) ? raw : raw == null ? [] : [raw]

    const facts: MappedFact[] = []
    const observations: MappedObservation[] = []

    for (const rec of records) {
        if (map.fact) {
            const subjectExternalId = toStr(resolvePath(rec, map.fact.subjectExternalIdPath))
            const content = renderTemplate(map.fact.contentTemplate, rec).trim()
            if (subjectExternalId && content.length > 0) {
                const metadata: Record<string, unknown> = {
                    subject: { kind: map.fact.subjectKind, externalId: subjectExternalId },
                }
                for (const [k, p] of Object.entries(map.fact.metadataPaths ?? {})) {
                    const v = resolvePath(rec, p)
                    if (v !== undefined) metadata[k] = v
                }
                facts.push({
                    type: map.fact.type ?? MemoryItemType.FACT,
                    content,
                    category: map.fact.category,
                    importance: map.fact.importance,
                    scope: MemoryScope.PROJECT,
                    validFrom: map.fact.validFromPath ? toStr(resolvePath(rec, map.fact.validFromPath)) : undefined,
                    metadata,
                })
            }
        }
        if (map.observation) {
            const subjectExternalId = toStr(resolvePath(rec, map.observation.subjectExternalIdPath))
            const valueNumeric = asNumber(resolvePath(rec, map.observation.valuePath))
            if (subjectExternalId && valueNumeric !== undefined) {
                observations.push({
                    subjectKind: map.observation.subjectKind,
                    subjectExternalId,
                    attributeKey: map.observation.attributeKey,
                    valueNumeric,
                    observedAt: map.observation.observedAtPath ? toStr(resolvePath(rec, map.observation.observedAtPath)) : undefined,
                })
            }
        }
    }
    return { facts, observations }
}
