import { apId, AuthMode } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import * as fs from 'fs'
import * as path from 'path'
import { parse as parseYaml } from 'yaml'
import { repoFactory } from '../core/db/repo-factory'
import { ProviderEntity } from './provider.entity'

const providerRepo = repoFactory(ProviderEntity)

/**
 * Map Nango's auth_mode strings to our AuthMode enum.
 * We collapse MCP_OAUTH2, APP, etc. into the closest standard mode.
 */
function mapAuthMode(nangoMode: string): AuthMode {
    const mapping: Record<string, AuthMode> = {
        OAUTH2: AuthMode.OAUTH2,
        OAUTH1: AuthMode.OAUTH1,
        OAUTH2_CC: AuthMode.OAUTH2_CC,
        API_KEY: AuthMode.API_KEY,
        BASIC: AuthMode.BASIC,
        JWT: AuthMode.JWT,
        TWO_STEP: AuthMode.TWO_STEP,
        CUSTOM: AuthMode.CUSTOM,
        NONE: AuthMode.NONE,
        // Nango-specific modes mapped to closest standard
        MCP_OAUTH2: AuthMode.OAUTH2,
        MCP_OAUTH2_GENERIC: AuthMode.OAUTH2,
        APP: AuthMode.OAUTH2,
        APP_STORE: AuthMode.CUSTOM,
        INSTALL_PLUGIN: AuthMode.CUSTOM,
        SIGNATURE: AuthMode.CUSTOM,
        BILL: AuthMode.CUSTOM,
        TBA: AuthMode.CUSTOM,
    }
    return mapping[nangoMode] ?? AuthMode.CUSTOM
}

interface NangoProviderDef {
    display_name?: string
    auth_mode?: string
    authorization_url?: string
    token_url?: string
    refresh_url?: string
    default_scopes?: string[]
    scope_separator?: string
    authorization_params?: Record<string, unknown>
    token_params?: Record<string, unknown>
    proxy?: {
        base_url?: string
        headers?: Record<string, string>
        query?: Record<string, string>
        retry?: Record<string, unknown>
        paginate?: Record<string, unknown>
        decompress?: boolean
    }
    connection_config?: Record<string, unknown>
    connection_configuration?: string[]
    categories?: string[]
    disable_pkce?: boolean
    authorization_method?: string
    body_format?: string
    token_response_metadata?: string[]
    alternate_access_token_response_path?: string
    revoke_url?: string
    docs?: string
    [key: string]: unknown
}

function buildConnectionConfigFields(
    def: NangoProviderDef,
): Record<string, unknown> | null {
    // Some providers use connection_config (rich schema), others use connection_configuration (simple list)
    if (def.connection_config && typeof def.connection_config === 'object') {
        return def.connection_config as Record<string, unknown>
    }
    if (def.connection_configuration && Array.isArray(def.connection_configuration)) {
        const fields: Record<string, unknown> = {}
        for (const fieldName of def.connection_configuration) {
            fields[fieldName] = { type: 'string', title: fieldName }
        }
        return fields
    }
    return null
}

function nangoToProvider(slug: string, def: NangoProviderDef) {
    const proxyConfig = def.proxy
        ? {
            retry: def.proxy.retry,
            paginate: def.proxy.paginate,
            decompress: def.proxy.decompress,
        }
        : null

    return {
        id: apId(),
        slug,
        displayName: def.display_name ?? slug,
        authMode: mapAuthMode(def.auth_mode ?? 'NONE'),
        authorizationUrl: def.authorization_url ?? null,
        tokenUrl: def.token_url ?? null,
        refreshUrl: def.refresh_url ?? null,
        defaultScopes: def.default_scopes ?? null,
        scopeSeparator: def.scope_separator ?? ' ',
        authorizationParams: def.authorization_params ?? null,
        tokenParams: def.token_params ?? null,
        proxyBaseUrl: def.proxy?.base_url ?? null,
        proxyConfig,
        connectionConfigFields: buildConnectionConfigFields(def),
        categories: def.categories ?? [],
        disablePkce: def.disable_pkce ?? false,
        authorizationMethod: def.authorization_method ?? 'body',
        bodyFormat: def.body_format ?? 'form',
        tokenResponseMetadata: def.token_response_metadata ?? null,
        alternateAccessTokenResponsePath: def.alternate_access_token_response_path ?? null,
        docs: def.docs ?? null,
        // Local logos copied from Nango's repo (served as static assets)
        logoUrl: `/images/provider-logos/${slug}.svg`,
        // Token revocation URL (from Nango's providers.yaml if available)
        revokeUrl: (def.revoke_url ?? null) as string | null,
        // Native OAuth is disabled by default — super admin enables per-provider after testing
        nativeOAuthEnabled: false,
    }
}

/**
 * Seed the provider registry from Nango's providers.yaml.
 * Only runs if the provider table is empty.
 *
 * The YAML file is expected at the repo root: nango-master/packages/providers/providers.yaml
 */
export async function seedProviders(log: FastifyBaseLogger): Promise<void> {
    const existingCount = await providerRepo().count()
    if (existingCount > 0) {
        log.info({ existingCount }, '[provider-seed] Provider table already populated, checking for backfill')
        await backfillProviderMetadata(log)
        return
    }

    // Resolve the providers.yaml path — check multiple locations for Docker, dev, and built contexts
    const possiblePaths = [
        // Docker: copied into src/app/provider/data/ — resolve from dist __dirname back to src
        path.resolve(__dirname, '../../../src/app/provider/data/providers.yaml'),
        // Docker: relative to CWD (/usr/src/app)
        path.resolve(process.cwd(), 'packages/server/api/src/app/provider/data/providers.yaml'),
        // Local dev: __dirname is src/app/provider/
        path.resolve(__dirname, 'data/providers.yaml'),
        // Repo root nango-master
        path.resolve(process.cwd(), 'nango-master/packages/providers/providers.yaml'),
        path.resolve(__dirname, '../../../../../../../../nango-master/packages/providers/providers.yaml'),
    ]

    let yamlContent: string | null = null
    let usedPath: string | null = null
    for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
            yamlContent = fs.readFileSync(p, 'utf-8')
            usedPath = p
            break
        }
    }

    if (!yamlContent) {
        log.warn({ possiblePaths }, '[provider-seed] providers.yaml not found, skipping seed')
        return
    }

    log.info({ path: usedPath }, '[provider-seed] Parsing providers.yaml')

    const parsed = parseYaml(yamlContent) as Record<string, NangoProviderDef>

    const providers = Object.entries(parsed)
        .filter(([, def]) => def && typeof def === 'object' && def.display_name)
        .map(([slug, def]) => nangoToProvider(slug, def))

    // Batch insert in chunks
    const CHUNK_SIZE = 100
    let inserted = 0
    for (let i = 0; i < providers.length; i += CHUNK_SIZE) {
        const chunk = providers.slice(i, i + CHUNK_SIZE)
        await providerRepo()
            .createQueryBuilder()
            .insert()
            .values(chunk as any)
            .orIgnore() // Skip duplicates on slug conflict
            .execute()
        inserted += chunk.length
    }

    log.info({ total: providers.length, inserted }, '[provider-seed] Provider registry seeded')
}

/**
 * Backfill provider metadata fields (logoUrl, revokeUrl) for existing rows.
 * Runs idempotently on startup — only updates rows where the field is NULL.
 */
async function backfillProviderMetadata(log: FastifyBaseLogger): Promise<void> {
    const { databaseConnection } = await import('../database/database-connection')

    // Backfill logoUrl to local static assets for all non-local rows
    const logoResult = await databaseConnection().query(`
        UPDATE "provider"
        SET "logoUrl" = '/images/provider-logos/' || slug || '.svg'
        WHERE "logoUrl" IS NULL
           OR "logoUrl" NOT LIKE '/images/%'
    `)
    const logosUpdated = (logoResult as any)?.[1] ?? 0

    // Backfill revokeUrl from Nango's providers.yaml
    const possiblePaths = [
        path.resolve(__dirname, '../../../src/app/provider/data/providers.yaml'),
        path.resolve(process.cwd(), 'packages/server/api/src/app/provider/data/providers.yaml'),
        path.resolve(__dirname, 'data/providers.yaml'),
    ]
    let yamlContent: string | null = null
    for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
            yamlContent = fs.readFileSync(p, 'utf-8')
            break
        }
    }
    if (yamlContent) {
        const parsed = parseYaml(yamlContent) as Record<string, NangoProviderDef>
        let revokeUrlsUpdated = 0
        for (const [slug, def] of Object.entries(parsed)) {
            if (def?.revoke_url) {
                const result = await databaseConnection().query(
                    `UPDATE "provider" SET "revokeUrl" = $1 WHERE slug = $2 AND "revokeUrl" IS NULL`,
                    [def.revoke_url, slug],
                )
                if ((result as any)?.[1] > 0) revokeUrlsUpdated++
            }
        }
        log.info({ logosUpdated, revokeUrlsUpdated }, '[provider-seed] Backfilled provider metadata')
    }
    else {
        log.info({ logosUpdated }, '[provider-seed] Backfilled logos (no YAML for revoke URLs)')
    }
}
