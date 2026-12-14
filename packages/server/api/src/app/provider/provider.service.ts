import { apId, AuthMode, isNil, Provider, SeekPage } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Equal, ILike } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { ProviderEntity } from './provider.entity'

const providerRepo = repoFactory(ProviderEntity)

// In-memory LRU cache for provider lookups by slug
const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const cache = new Map<string, { data: Provider; fetchedAt: number }>()

function getCached(slug: string): Provider | undefined {
    const entry = cache.get(slug)
    if (entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
        return entry.data
    }
    if (entry) {
        cache.delete(slug)
    }
    return undefined
}

function setCache(slug: string, data: Provider): void {
    // Evict oldest entries if cache grows too large
    if (cache.size > 1000) {
        const oldest = cache.keys().next().value
        if (oldest) {
            cache.delete(oldest)
        }
    }
    cache.set(slug, { data, fetchedAt: Date.now() })
}

/**
 * Interpolate template strings like `${connectionConfig.domain}` in provider URLs.
 * Supports fallback syntax: `https://${connectionConfig.hostname}/path || https://default.com/path`
 */
export function interpolateUrl(
    template: string | null | undefined,
    connectionConfig: Record<string, string>,
): string | null {
    if (isNil(template)) return null

    // Handle fallback syntax: "template1 || template2"
    const parts = template.split(' || ')
    for (const part of parts) {
        const interpolated = part.replace(
            /\$\{connectionConfig\.(\w+)\}/g,
            (_match, key: string) => connectionConfig[key] ?? '',
        )
        // If all placeholders were resolved (no empty substitutions), return this part
        if (!interpolated.includes('${}') && !interpolated.includes('///')
            && interpolated === part.replace(/\$\{connectionConfig\.\w+\}/g, () => 'REPLACED')) {
            return interpolated
        }
        // Check if the interpolated result actually has all values filled in
        const hasEmptySubstitutions = /\$\{connectionConfig\.\w+\}/.test(interpolated)
        if (!hasEmptySubstitutions) {
            return interpolated
        }
    }

    // Return the last fallback interpolated as best-effort
    const lastPart = parts[parts.length - 1]
    return lastPart.replace(
        /\$\{connectionConfig\.(\w+)\}/g,
        (_match, key: string) => connectionConfig[key] ?? '',
    )
}

export const providerService = (log: FastifyBaseLogger) => ({
    async getBySlug(slug: string): Promise<Provider | null> {
        const cached = getCached(slug)
        if (cached) return cached

        const provider = await providerRepo().findOneBy({ slug })
        if (provider) {
            setCache(slug, provider)
        }
        return provider ?? null
    },

    async getBySlugOrThrow(slug: string): Promise<Provider> {
        const provider = await this.getBySlug(slug)
        if (isNil(provider)) {
            throw new Error(`Provider not found: ${slug}`)
        }
        return provider
    },

    async list(params: {
        cursor: string | undefined
        limit: number
        authMode?: AuthMode
        category?: string
        search?: string
    }): Promise<SeekPage<Provider>> {
        const decodedCursor = paginationHelper.decodeCursor(params.cursor)
        const paginator = buildPaginator({
            entity: ProviderEntity,
            query: {
                limit: params.limit,
                order: 'ASC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })

        const queryBuilder = providerRepo()
            .createQueryBuilder('provider')

        if (!isNil(params.authMode)) {
            queryBuilder.andWhere('"provider"."authMode" = :authMode', { authMode: params.authMode })
        }
        if (!isNil(params.category)) {
            queryBuilder.andWhere(':category = ANY("provider"."categories")', { category: params.category })
        }
        if (!isNil(params.search)) {
            queryBuilder.andWhere(
                '("provider"."displayName" ILIKE :search OR "provider"."slug" ILIKE :search)',
                { search: `%${params.search}%` },
            )
        }

        queryBuilder.orderBy('"provider"."displayName"', 'ASC')

        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data, cursor)
    },

    async upsert(params: Omit<Provider, 'id' | 'created' | 'updated'>): Promise<Provider> {
        const existing = await providerRepo().findOneBy({ slug: params.slug })
        const id = existing?.id ?? apId()

        const provider = {
            id,
            ...params,
        } as any

        await providerRepo().upsert(provider, ['slug'])
        cache.delete(params.slug)

        log.info({ slug: params.slug }, 'Provider upserted')
        return providerRepo().findOneByOrFail({ slug: params.slug })
    },

    async count(): Promise<number> {
        return providerRepo().count()
    },

    resolveProxyBaseUrl(
        provider: Provider,
        connectionConfig: Record<string, string>,
    ): string | null {
        return interpolateUrl(provider.proxyBaseUrl, connectionConfig)
    },

    resolveTokenUrl(
        provider: Provider,
        connectionConfig: Record<string, string>,
    ): string | null {
        return interpolateUrl(provider.tokenUrl, connectionConfig)
    },

    resolveAuthorizationUrl(
        provider: Provider,
        connectionConfig: Record<string, string>,
    ): string | null {
        return interpolateUrl(provider.authorizationUrl, connectionConfig)
    },

    clearCache(): void {
        cache.clear()
    },

    async setNativeOAuthEnabled(slug: string, enabled: boolean): Promise<Provider> {
        await providerRepo().update({ slug }, { nativeOAuthEnabled: enabled } as any)
        cache.delete(slug)
        log.info({ slug, enabled }, 'Provider native OAuth flag updated')
        return providerRepo().findOneByOrFail({ slug })
    },
})
