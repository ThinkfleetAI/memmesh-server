import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { BrainPricingModel } from '../marketplace/brain-pricing'

/**
 * A Brain is a sellable/consumable unit of memory published behind the Mesh
 * Router (runbook §13). MR-10 is the registry + Brain Card manifest: a brain
 * can be registered, versioned, and fetched via the catalog API. Per-brain
 * keys + metering + public catalog browse are later tickets (MR-11/12/13).
 *
 * This increment is project-scoped (a brain is owned by a project), mirroring
 * the McpServer feature. `card` holds the full Brain Card manifest as jsonb;
 * the queryable fields (externalId slug, name, domain, version, visibility,
 * status) are first-class columns.
 */

export type BrainId = ApId

/** The canonical read contract every published brain must answer (runbook §13.2). */
export const BRAIN_INTERFACE_V1 = 'v1'

export enum BrainVisibility {
    PUBLIC = 'PUBLIC',
    UNLISTED = 'UNLISTED',
    PRIVATE = 'PRIVATE',
}

export enum BrainStatus {
    DRAFT = 'DRAFT',
    PUBLISHED = 'PUBLISHED',
    ARCHIVED = 'ARCHIVED',
}

/**
 * The Lago feature code that entitles a buyer to a specific brain (§13.5).
 * Keyed by the stable externalId slug, not the ApId, so the code survives a
 * brain being re-registered and reads legibly on an invoice.
 */
export function brainEntitlementCode(externalId: string): string {
    return `memory.brain.${externalId}`
}

/** Brain Card manifest (runbook §13.3) — stored as jsonb on the brain row. */
export const BrainCard = Type.Object({
    ontologyRef: Type.Optional(Type.String()),
    provenance: Type.Optional(Type.Array(Type.Object({
        source: Type.String(),
        license: Type.String(),
        url: Type.Optional(Type.String()),
    }))),
    changelogRef: Type.Optional(Type.String()),
    coverage: Type.Optional(Type.Object({
        subjects: Type.Optional(Type.Number()),
        facts: Type.Optional(Type.Number()),
        // The induced reasoning layer (procedures/checklists/decompositions) is
        // what makes a brain worth more than a plain facts/RAG dataset, so the
        // card advertises it as first-class coverage. Written by
        // induce-brain-reasoning.ts; a facts-only brain reports total: 0.
        reasoning: Type.Optional(Type.Object({
            procedures: Type.Optional(Type.Number()),
            checklists: Type.Optional(Type.Number()),
            decompositions: Type.Optional(Type.Number()),
            total: Type.Optional(Type.Number()),
        })),
        freshness: Type.Optional(Type.String()),
    })),
    evaluation: Type.Optional(Type.Object({
        benchmark: Type.Optional(Type.String()),
        score: Type.Optional(Type.Number()),
    })),
    predictEnabled: Type.Optional(Type.Boolean()),
    // Whether this brain exposes emergent-behavior discovery to consumers (the
    // behaviors tool). Optional per-brain declaration, mirroring predictEnabled;
    // defaults to off for brains that predate it.
    behaviorsEnabled: Type.Optional(Type.Boolean()),
    // Capability tools this brain has activated (Brain Studio "Tools" tab). Each
    // references a tool in the shared capability library by `ref`; activation +
    // config are per-brain. Answer-time tools run on the customer path
    // (memory_answer) before the LLM tail. See docs/specs/brain-studio-ia.md §4.
    tools: Type.Optional(Type.Array(Type.Object({
        ref: Type.String(),
        enabled: Type.Optional(Type.Boolean()),
    }))),
    // NOTE: pricing is deliberately NOT on the card. It used to be, but money
    // has to be queryable and constrained — the settlement job aggregates on
    // it — so it lives in first-class `brain` columns (see BrainPricing).
})
export type BrainCard = Static<typeof BrainCard>

// Brain archetype (two-brain skeleton design). A KNOWLEDGE brain stores its
// content; a LIVE brain stores only a derived layer + connector sources and
// reaches out to APIs/MCP on refresh.
export enum BrainType {
    KNOWLEDGE = 'knowledge',
    LIVE = 'live',
}

// Who supplies the credential (and bears the upstream cost) for a live brain's
// connectors. Design-doc §11.3 / §4. First-class column (settlement-adjacent).
export enum CredentialMode {
    CONSUMER_BYO = 'consumer_byo',       // consumer's keys, consumer pays upstream
    SELLER_PROVIDED = 'seller_provided', // seller's keys + infra cost, premium price
}

export const Brain = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    // Stable slug the Router addresses the brain by, e.g. "sec-edgar-financials".
    // Unique per owning project.
    externalId: Type.String(),
    name: Type.String(),
    domain: Nullable(Type.String()),
    // Brain Interface contract version the brain conforms to (BRAIN_INTERFACE_V1).
    brainInterface: Type.String(),
    version: Type.String(),
    // Archetype: 'knowledge' (default) or 'live'. Defaults preserve every
    // existing brain as a knowledge brain.
    type: Type.Enum(BrainType),
    // Only meaningful for a LIVE brain; null otherwise.
    credentialMode: Nullable(Type.Enum(CredentialMode)),
    visibility: Type.Enum(BrainVisibility),
    status: Type.Enum(BrainStatus),
    rightsAttested: Type.Boolean(),
    card: Nullable(BrainCard),
    // What the seller charges (MR-14). Money — first-class columns, not card.
    pricingModel: Type.Enum(BrainPricingModel),
    pricePerCallMicros: Nullable(Type.Number()),
    monthlyPriceCents: Nullable(Type.Number()),
    // Per-brain toggle for the LLM knowledge-graph extraction pass (a premium,
    // metered feature — EXTRACT_KG). Tri-state on purpose: `null` = inherit the
    // engine's global default (MEMORY_LLM_EXTRACTION_ENABLED), so existing brains
    // are unchanged; `true`/`false` = explicit customer override. Only `true`
    // meters EXTRACT_KG. (BYO-LLM will skip metering here — see issue #257.)
    kgExtractionEnabled: Nullable(Type.Boolean()),
})
export type Brain = Static<typeof Brain>

export const CreateBrainRequest = Type.Object({
    externalId: Type.String(),
    name: Type.String(),
    domain: Type.Optional(Type.String()),
    version: Type.Optional(Type.String()),
    // Defaults to KNOWLEDGE when omitted (back-compatible).
    type: Type.Optional(Type.Enum(BrainType)),
    credentialMode: Type.Optional(Type.Enum(CredentialMode)),
    visibility: Type.Optional(Type.Enum(BrainVisibility)),
    rightsAttested: Type.Optional(Type.Boolean()),
    card: Type.Optional(BrainCard),
    // Omit to inherit the engine default; set true/false for an explicit override.
    kgExtractionEnabled: Type.Optional(Type.Boolean()),
})
export type CreateBrainRequest = Static<typeof CreateBrainRequest>

// ── Live-brain connector sources (design-doc §11.4) ──────────────────────────
// The persisted wrapper around a declarative http|mcp source. `spec` holds the
// ConnectorSource config (validated server-side); `connectionId` refs the
// app_connection credential; refresh bookkeeping tracks incremental pulls.
export enum ConnectorSourceStatus {
    ACTIVE = 'active',
    PAUSED = 'paused',
    ERROR = 'error',
}

export const BrainConnectorSource = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    brainId: ApId,
    name: Type.String(),
    sourceType: Type.Union([Type.Literal('http'), Type.Literal('mcp')]),
    spec: Type.Unknown(),                     // the ConnectorSource config
    connectionId: Nullable(Type.String()),    // app_connection id (credential)
    status: Type.Enum(ConnectorSourceStatus),
    lastRefreshAt: Nullable(Type.String()),
    lastCursor: Nullable(Type.String()),
    lastError: Nullable(Type.String()),
})
export type BrainConnectorSource = Static<typeof BrainConnectorSource>

export const CreateConnectorSourceRequest = Type.Object({
    name: Type.String(),
    sourceType: Type.Union([Type.Literal('http'), Type.Literal('mcp')]),
    spec: Type.Unknown(),
    connectionId: Type.Optional(Type.String()),
})
export type CreateConnectorSourceRequest = Static<typeof CreateConnectorSourceRequest>

export const UpdateBrainRequest = Type.Object({
    name: Type.Optional(Type.String()),
    domain: Type.Optional(Type.String()),
    version: Type.Optional(Type.String()),
    visibility: Type.Optional(Type.Enum(BrainVisibility)),
    status: Type.Optional(Type.Enum(BrainStatus)),
    rightsAttested: Type.Optional(Type.Boolean()),
    card: Type.Optional(BrainCard),
    // Nullable so a customer can clear an override back to "inherit engine default".
    kgExtractionEnabled: Type.Optional(Nullable(Type.Boolean())),
})
export type UpdateBrainRequest = Static<typeof UpdateBrainRequest>

export const ListBrainsRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
})
export type ListBrainsRequest = Static<typeof ListBrainsRequest>

// ─── Catalog (MR-13) ────────────────────────────────────────────────

/**
 * The public projection of a brain — what a *buyer* sees when browsing the
 * catalog. Deliberately omits the owner's projectId and the status/visibility
 * columns: everything in the catalog is PUBLISHED + PUBLIC by construction, and
 * leaking the owning project id would let a buyer address the seller's store
 * directly. The pricing fields tell a buyer what it costs BEFORE they commit —
 * a storefront that hides the price isn't a storefront.
 */
export const CatalogBrain = Type.Object({
    id: ApId,
    externalId: Type.String(),
    name: Type.String(),
    domain: Nullable(Type.String()),
    brainInterface: Type.String(),
    version: Type.String(),
    rightsAttested: Type.Boolean(),
    card: Nullable(BrainCard),
    pricingModel: Type.Enum(BrainPricingModel),
    pricePerCallMicros: Nullable(Type.Number()),
    monthlyPriceCents: Nullable(Type.Number()),
    /** Convenience: true for anything that isn't FREE. */
    paid: Type.Boolean(),
    /** The Lago feature code a buyer needs for a paid brain (null when free). */
    entitlementCode: Nullable(Type.String()),
    created: Type.String(),
    updated: Type.String(),
})
export type CatalogBrain = Static<typeof CatalogBrain>

export const ListCatalogRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
    // Facets. `search` matches name/externalId (case-insensitive substring).
    domain: Type.Optional(Type.String()),
    search: Type.Optional(Type.String()),
})
export type ListCatalogRequest = Static<typeof ListCatalogRequest>
