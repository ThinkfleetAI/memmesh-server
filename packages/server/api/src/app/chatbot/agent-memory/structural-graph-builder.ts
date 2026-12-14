import { FastifyBaseLogger } from 'fastify'
import {
    ClawdbotMemoryItem,
    MemoryEntityType,
    MemoryScope,
} from '@activepieces/shared'
import { memoryGraphService } from './memory-graph-service'

/**
 * Structural knowledge-graph builder (P1, issue #211).
 *
 * Builds entities + edges DETERMINISTICALLY from a memory item's structured
 * metadata — NO LLM. This is the `graphMode: 'structural'` path from the
 * two-brain skeleton design doc: for schema'd data (SEC facts, market data,
 * …) the entities and relationships are already in the fields, so paying
 * claude-haiku to re-derive them is pure waste (and was the cost bleed).
 *
 * Canonical identity is INHERITED from the source's authoritative id (CIK for
 * SEC) rather than resolved — the strongest form of entity canonicalization.
 * `resolveEntity` already matches on canonicalName OR aliases, so keying the
 * company on its name with [ticker, CIK] aliases means every future mention
 * (by ticker or CIK) links to the same node.
 */

/** The structured shape a SEC company-fact memory item carries in metadata. */
type CompanyFactMapping = {
    company: { name: string, ticker: string, cik: string }
    concept: string
    fiscalYear?: number
    value?: number
    unit?: string
    form?: string
    periodEnd?: string
}

/**
 * Recognize + extract the company-fact shape from an item's metadata. Pure and
 * testable; returns null for anything that isn't a structured company fact.
 */
export function mapCompanyFact(item: Pick<ClawdbotMemoryItem, 'metadata'>): CompanyFactMapping | null {
    const md = (item.metadata ?? {}) as Record<string, unknown>
    const subject = md.subject as { kind?: string, externalId?: string } | undefined
    if (subject?.kind !== 'company') return null
    const cik = typeof md.cik === 'string' ? md.cik : undefined
    const ticker = (typeof md.ticker === 'string' ? md.ticker : subject.externalId) ?? undefined
    const concept = typeof md.concept === 'string' ? md.concept : undefined
    // A structural company fact needs a canonical id (cik), a ticker, and the
    // metric it describes. Without those we can't build a trustworthy edge.
    if (!cik || !ticker || !concept) return null
    const company = typeof md.company === 'string' && md.company.length > 0 ? md.company : ticker
    return {
        company: { name: company, ticker, cik },
        concept,
        fiscalYear: typeof md.fiscalYear === 'number' ? md.fiscalYear : undefined,
        value: typeof md.value === 'number' ? md.value : undefined,
        unit: typeof md.unit === 'string' ? md.unit : undefined,
        form: typeof md.form === 'string' ? md.form : undefined,
        periodEnd: typeof md.periodEnd === 'string' ? md.periodEnd : undefined,
    }
}

/**
 * If `item` is a structured company fact, build its graph (company + metric
 * concept entities, and a company —reports_metric→ concept edge carrying the
 * fiscal year / value). Returns true if it handled the item (so the caller can
 * skip the LLM extractor), false if the item isn't structural.
 *
 * Idempotency note: `createEdge` does not dedupe today. The edge metadata
 * carries a deterministic `dedupeKey` (cik:concept:fy) so a follow-up can add a
 * skip-if-present guard; a one-shot backfill run stays clean without it.
 */
export async function buildStructuralGraphForItem(params: {
    item: ClawdbotMemoryItem
    platformId: string
    projectId: string | null
    log: FastifyBaseLogger
}): Promise<boolean> {
    const { item, platformId, projectId, log } = params
    const fact = mapCompanyFact(item)
    if (!fact) return false

    const svc = memoryGraphService(log)
    const scope = item.scope ?? MemoryScope.PROJECT

    // Company — canonical by name, aliased by ticker + CIK so any mention links.
    const company = await svc.resolveEntity({
        platformId,
        projectId,
        name: fact.company.ticker, // ticker is the most common mention form
        type: MemoryEntityType.ORG,
        scope,
        createIfMissing: false,
    }) ?? await svc.createEntity({
        platformId,
        projectId,
        type: MemoryEntityType.ORG,
        canonicalName: fact.company.name,
        aliases: [fact.company.ticker, `CIK${fact.company.cik}`],
        scope,
        metadata: { cik: fact.company.cik, ticker: fact.company.ticker },
    })

    // Metric concept — shared across companies (e.g. "Net Income").
    const concept = await svc.resolveEntity({
        platformId,
        projectId,
        name: fact.concept,
        type: MemoryEntityType.CONCEPT,
        scope,
        createIfMissing: true,
    })
    if (!concept) return true // resolve w/ createIfMissing shouldn't return null; guard anyway

    // Idempotency: one edge per (company, concept, fiscal year). Re-ingesting the
    // same fact (e.g. an overlapping resumable re-seed) must not duplicate it.
    const dedupeKey = `${fact.company.cik}:${fact.concept}:${fact.fiscalYear ?? ''}`
    if (await svc.edgeExists({ platformId, projectId, subjectId: company.id, predicate: 'reports_metric', dedupeKey })) {
        return true
    }

    await svc.createEdge({
        platformId,
        projectId,
        subjectId: company.id,
        predicate: 'reports_metric',
        objectId: concept.id,
        scope,
        sourceMemoryId: item.id,
        // The relationship is valid as of the fiscal period-end (bi-temporal).
        validFrom: fact.periodEnd,
        metadata: {
            fiscalYear: fact.fiscalYear,
            value: fact.value,
            unit: fact.unit,
            form: fact.form,
            periodEnd: fact.periodEnd,
            dedupeKey,
        },
    })
    return true
}
