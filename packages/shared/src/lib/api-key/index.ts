import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { Permission } from '../common/security/permission'

/**
 * Scope strings that gate what an API key can do. Grouped by resource:verb.
 * An empty / undefined `permissions` array means full admin access
 * (backward-compatible with the platform-admin-only era before scopes existed).
 *
 * Grouped here for cross-consumer reuse (engage public API, platform admin
 * API, webhooks). Keep in sync with the backend's scope-aware route guards.
 */
export const ApiKeyScope = {
    // engage public API scopes — match /v1/engage/* routes
    CONTACTS_READ: 'contacts:read',
    CONTACTS_WRITE: 'contacts:write',
    EVENTS_READ: 'events:read',
    EVENTS_WRITE: 'events:write',
    JOURNEYS_READ: 'journeys:read',
    JOURNEYS_TRIGGER: 'journeys:trigger',
    MESSAGES_RENDER: 'messages:render',
    LOCATIONS_READ: 'locations:read',
    LOCATIONS_WRITE: 'locations:write',
    WEBHOOKS_MANAGE: 'webhooks:manage',
    // platform-admin scopes for automation against /v1/*
    FLOWS_READ: 'flows:read',
    FLOWS_WRITE: 'flows:write',
    RUNS_READ: 'runs:read',
    RUNS_TRIGGER: 'runs:trigger',
    CONNECTIONS_READ: 'connections:read',
    CONNECTIONS_WRITE: 'connections:write',
    // ingestion scope — granted to system-managed keys provisioned for
    // bulk-load destinations (Airbyte HTTP destination, future CSV import,
    // partner webhooks). Holders can upsert Customer/Product/Order/Quote
    // rows scoped to the key's projectIds via /v1/ingestion/*.
    INGESTION_WRITE: 'ingestion:write',
    // memory-product scopes — gate the memory MCP / engine API (/v1/memory/*,
    // /v1/projects/:id/mcp-server/*). MemMesh keys only ever need these.
    MEMORY_READ: 'memory:read',
    MEMORY_WRITE: 'memory:write',
    // Brain (marketplace) scopes. Memory scopes already grant the matching brain
    // permission for back-compat (see SCOPE_TO_PERMISSIONS), so these exist for
    // the finer case: a key that should reach brains WITHOUT full memory access
    // (e.g. a publish-only or catalog-only integration).
    BRAIN_READ: 'brain:read',
    BRAIN_WRITE: 'brain:write',
    // Governance scope — the Memory Steward console (precedence policy, review
    // queue, governance). Enforced by MANAGE_MEMORY_POLICY on the admin routes.
    POLICY_MANAGE: 'policy:manage',
} as const
export type ApiKeyScopeValue = (typeof ApiKeyScope)[keyof typeof ApiKeyScope]

export const ALL_API_KEY_SCOPES: ApiKeyScopeValue[] = Object.values(ApiKeyScope)

/**
 * The memory product's grantable scopes, grouped + labelled for the API-keys UI.
 * This is the single source of truth the /scopes endpoint serves and both the
 * create and edit dialogs render — so a new capability shows up in the console
 * by adding one row here (and its SCOPE_TO_PERMISSIONS mapping), not by editing
 * hardcoded copy in the UI. Only scopes that a SERVICE key can actually exercise
 * belong here: predictions/behaviors/outcome-loop are READ/WRITE_MEMORY, so they
 * ride the memory rows rather than getting toggles that would silently do nothing.
 */
export type ApiKeyScopeInfo = {
    scope: ApiKeyScopeValue
    /** UI grouping bucket, e.g. 'Memory' | 'Brain' | 'Admin'. */
    group: string
    label: string
    description: string
}

export const MEMORY_API_SCOPE_CATALOG: ApiKeyScopeInfo[] = [
    {
        scope: ApiKeyScope.MEMORY_READ,
        group: 'Memory',
        label: 'Read memory',
        description: 'Search & read memory, run predictions, read behaviors & cohorts, and read outcome effectiveness. Also grants reading brains & the catalog.',
    },
    {
        scope: ApiKeyScope.MEMORY_WRITE,
        group: 'Memory',
        label: 'Write memory',
        description: 'Save & update memory, extract patterns, and record decisions & outcomes (the learning loop). Also grants creating & publishing brains.',
    },
    {
        scope: ApiKeyScope.BRAIN_READ,
        group: 'Brain',
        label: 'Read brains',
        description: 'List & read brains and the marketplace catalog, and consume a brain over MCP. (Read memory already includes this — use this for a brain-only key.)',
    },
    {
        scope: ApiKeyScope.BRAIN_WRITE,
        group: 'Brain',
        label: 'Publish brains',
        description: 'Register, update, price, and publish brains to the catalog. (Write memory already includes this — use this for a brain-only key.)',
    },
    {
        scope: ApiKeyScope.POLICY_MANAGE,
        group: 'Admin',
        label: 'Manage memory policy',
        description: 'Configure the Memory Steward console — brain-vs-local precedence, the review/adjudication queue, and governance settings.',
    },
]

/** Flat list of the memory-product scopes (derived from the catalog). */
export const MEMORY_API_SCOPES: ApiKeyScopeValue[] = MEMORY_API_SCOPE_CATALOG.map((s) => s.scope)

/**
 * Maps a public scope string (resource:verb, what a key stores in its
 * `permissions` array) to the internal `Permission` enum values that route
 * guards actually check (via securityAccess.project(...)).
 *
 * WHY THIS EXISTS: keys are issued with colon-format scopes (e.g. 'memory:read')
 * but the RBAC guard on each route requires a `Permission` enum value
 * (e.g. Permission.READ_MEMORY). Without translation, a scoped key never
 * satisfies the guard and every request 403s once AP_API_KEY_SCOPING_ENABLED
 * is turned on. rbac-service expands a key's scopes through this table before
 * checking membership.
 *
 * Only scopes whose routes are enforced by the Permission-based RBAC layer
 * need entries here. Engage scopes (contacts:*, events:*, …) gate /v1/engage/*
 * via their own route-level scope checks, not the Permission RBAC layer, so
 * they are intentionally absent.
 *
 * NOTE: the memory product authorizes at read/write granularity — predictions,
 * behaviors, the outcome loop, and the brain registry/marketplace are all
 * reads/writes over memory and are covered by MEMORY_READ / MEMORY_WRITE.
 * Finer per-capability scopes can be added here (and gated on new Permission
 * values) if that ever changes.
 *
 * Brains are part of that surface: a brain is the same memory primitive at a
 * portable scope, the SDK ships `tf.brains` against these routes, and the
 * routes guard on READ_BRAIN / WRITE_BRAIN. Omitting them here meant a memory
 * key expanded to memory permissions only, so EVERY brain call from an API key
 * 403'd ("API key lacks required permission: WRITE_BRAIN") — the registry was
 * unreachable for the SDK's own documented marketplace resource.
 *
 * Read/write stay symmetric with memory itself: `memory:write` grants only the
 * write permission, so a key that must also list/get brains carries
 * `memory:read` too.
 */
export const SCOPE_TO_PERMISSIONS: Partial<Record<ApiKeyScopeValue, Permission[]>> = {
    // Memory scopes keep granting the matching brain permission (back-compat:
    // the SDK's tf.brains ships against these routes, and existing memory keys
    // must keep reaching brains).
    [ApiKeyScope.MEMORY_READ]: [Permission.READ_MEMORY, Permission.READ_BRAIN],
    [ApiKeyScope.MEMORY_WRITE]: [Permission.WRITE_MEMORY, Permission.WRITE_BRAIN],
    // Standalone brain scopes — for a key that needs brains without full memory.
    [ApiKeyScope.BRAIN_READ]: [Permission.READ_BRAIN],
    [ApiKeyScope.BRAIN_WRITE]: [Permission.WRITE_BRAIN],
    // Governance / Steward console.
    [ApiKeyScope.POLICY_MANAGE]: [Permission.MANAGE_MEMORY_POLICY],
}

/**
 * Expand a key's stored scope/permission array into the set of `Permission`
 * values it grants. Handles both colon-format scopes (translated via
 * SCOPE_TO_PERMISSIONS) and any entries that are already `Permission` enum
 * values (passed through unchanged for backward compatibility).
 */
export function permissionsForScopes(scopes: string[]): Permission[] {
    const granted = new Set<Permission>()
    for (const scope of scopes) {
        const mapped = SCOPE_TO_PERMISSIONS[scope as ApiKeyScopeValue]
        if (mapped) {
            for (const permission of mapped) {
                granted.add(permission)
            }
        }
        else if ((Object.values(Permission) as string[]).includes(scope)) {
            // Already a Permission enum value (legacy keys / platform-admin keys).
            granted.add(scope as Permission)
        }
    }
    return Array.from(granted)
}

/** Engage-only subset — used by the `/v1/engage/*` route guards. */
export const ENGAGE_API_SCOPES: ApiKeyScopeValue[] = [
    ApiKeyScope.CONTACTS_READ,
    ApiKeyScope.CONTACTS_WRITE,
    ApiKeyScope.EVENTS_READ,
    ApiKeyScope.EVENTS_WRITE,
    ApiKeyScope.JOURNEYS_READ,
    ApiKeyScope.JOURNEYS_TRIGGER,
    ApiKeyScope.MESSAGES_RENDER,
    ApiKeyScope.LOCATIONS_READ,
    ApiKeyScope.LOCATIONS_WRITE,
    ApiKeyScope.WEBHOOKS_MANAGE,
]

export enum ApiKeyStatus {
    ACTIVE = 'active',
    REVOKED = 'revoked',
}

export const ApiKey = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    displayName: Type.String(),
    hashedValue: Type.String(),
    truncatedValue: Type.String(),
    lastUsedAt: Type.Optional(Type.String()),
    createdByUserId: Type.Optional(ApId),
    /** Scoped permissions — if empty/undefined, full access (backward compatible) */
    permissions: Type.Optional(Type.Array(Type.String())),
    /** Restrict to specific projects — if empty/undefined, all projects (backward compatible) */
    projectIds: Type.Optional(Type.Array(ApId)),
    /**
     * Optional location scope. When set, every request authenticated by this
     * key is scoped to the specified location (and its descendants via
     * locationService cascade). Null = project-wide, no location filter.
     */
    locationId: Type.Optional(Type.Union([ApId, Type.Null()])),
    /** Per-key requests/minute limit. Null/undefined = no per-key limit. */
    rateLimitPerMinute: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
    /** Absolute expiry timestamp, null = no expiry. */
    expiresAt: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    /** `active` (default) or `revoked`. Revoked keys fail validation. */
    status: Type.Optional(Type.Enum(ApiKeyStatus)),
    revokedAt: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    revokedByUserId: Type.Optional(Type.Union([ApId, Type.Null()])),
})
export type ApiKey = Static<typeof ApiKey>

export const ApiKeyResponseWithoutValue = Type.Omit(ApiKey, ['hashedValue'])
export type ApiKeyResponseWithoutValue = Static<typeof ApiKeyResponseWithoutValue>

export const ApiKeyResponseWithValue = Type.Composite([
    ApiKeyResponseWithoutValue,
    Type.Object({ value: Type.String() }),
])
export type ApiKeyResponseWithValue = Static<typeof ApiKeyResponseWithValue>

export const CreateApiKeyRequest = Type.Object({
    displayName: Type.String({ minLength: 1, maxLength: 128 }),
    permissions: Type.Optional(Type.Array(Type.String())),
    projectIds: Type.Optional(Type.Array(Type.String())),
    locationId: Type.Optional(Type.Union([ApId, Type.Null()])),
    rateLimitPerMinute: Type.Optional(Type.Number({ minimum: 1, maximum: 100000 })),
    expiresAt: Type.Optional(Type.String()),
})
export type CreateApiKeyRequest = Static<typeof CreateApiKeyRequest>

export const UpdateApiKeyRequest = Type.Object({
    displayName: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    permissions: Type.Optional(Type.Array(Type.String())),
    locationId: Type.Optional(Type.Union([ApId, Type.Null()])),
    rateLimitPerMinute: Type.Optional(Type.Union([Type.Number({ minimum: 1 }), Type.Null()])),
})
export type UpdateApiKeyRequest = Static<typeof UpdateApiKeyRequest>
