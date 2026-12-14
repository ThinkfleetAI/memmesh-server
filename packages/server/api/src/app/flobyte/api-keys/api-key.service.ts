import {
    ActivepiecesError,
    ApiKey,
    ApiKeyResponseWithValue,
    ApiKeyStatus,
    apId,
    assertNotNullOrUndefined,
    ErrorCode,
    FloByteEventName,
    isNil,
    secureApId,
    SeekPage,
    UpdateApiKeyRequest,
} from '@activepieces/shared'
import { cryptoUtils } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { FloByteApiKeyEntity } from './api-key.entity'
import { emitFloByteEvent } from '../audit-logs/flobyte-event-bus'

const API_KEY_TOKEN_LENGTH = 64
export const floByteApiKeyRepo = repoFactory<ApiKey>(FloByteApiKeyEntity)

type ApiKeyRow = ApiKey & { hashedValue: string; status?: ApiKeyStatus }

function stripHashed(row: ApiKeyRow): Omit<ApiKeyRow, 'hashedValue'> {
    const { hashedValue: _discard, ...rest } = row
    return rest
}

export const floByteApiKeyService = {
    async add({
        platformId,
        displayName,
        userEmail,
        createdByUserId,
        permissions,
        projectIds,
        locationId,
        rateLimitPerMinute,
        expiresAt,
    }: AddParams): Promise<ApiKeyResponseWithValue> {
        const generatedApiKey = generateApiKey()
        const savedApiKey = await floByteApiKeyRepo().save({
            id: apId(),
            platformId,
            displayName,
            hashedValue: generatedApiKey.secretHashed,
            truncatedValue: generatedApiKey.secretTruncated,
            createdByUserId,
            permissions: permissions ?? undefined,
            projectIds: projectIds ?? undefined,
            locationId: locationId ?? null,
            rateLimitPerMinute: rateLimitPerMinute ?? null,
            expiresAt: expiresAt ?? null,
            status: ApiKeyStatus.ACTIVE,
        } as ApiKey)
        emitFloByteEvent({
            name: FloByteEventName.API_KEY_CREATED,
            platformId,
            userEmail,
            data: { displayName },
        })
        const withoutHashed = stripHashed(savedApiKey as ApiKeyRow)
        return {
            ...withoutHashed,
            value: generatedApiKey.secret,
        } as ApiKeyResponseWithValue
    },

    async getByIdOrNull(id: string): Promise<ApiKey | null> {
        return floByteApiKeyRepo().findOneBy({ id })
    },

    /**
     * Lookup by plaintext value for backward-compatible existing auth paths.
     * Prefer `validate()` below for new callers — it enforces status, expiry,
     * and returns a typed principal instead of the raw entity.
     */
    async getByValue(key: string): Promise<ApiKey | null> {
        assertNotNullOrUndefined(key, 'key')
        const apiKey = await floByteApiKeyRepo().findOneBy({
            hashedValue: cryptoUtils.hashSHA256(key),
        })
        if (apiKey) {
            await floByteApiKeyRepo().update(apiKey.id, {
                lastUsedAt: new Date().toISOString(),
            })
        }
        return apiKey
    },

    /**
     * Validate an incoming plaintext key against all security checks:
     * prefix, hash lookup, status, expiry. Returns the resolved principal
     * on success, throws INVALID_BEARER_TOKEN on any failure with a message
     * that does not distinguish between unknown / revoked / expired
     * (timing-safe).
     */
    async validate(plaintext: string): Promise<{
        id: string
        platformId: string
        projectIds: string[]
        locationId: string | null
        permissions: string[]
        rateLimitPerMinute: number | null
    }> {
        if (!plaintext.startsWith('sk-')) {
            throw new ActivepiecesError({
                code: ErrorCode.INVALID_BEARER_TOKEN,
                params: { message: 'Invalid API key' },
            })
        }
        const hashed = cryptoUtils.hashSHA256(plaintext)
        const row = (await floByteApiKeyRepo().findOneBy({ hashedValue: hashed })) as ApiKeyRow | null
        if (!row || (row.status && row.status !== ApiKeyStatus.ACTIVE)) {
            throw new ActivepiecesError({
                code: ErrorCode.INVALID_BEARER_TOKEN,
                params: { message: 'Invalid API key' },
            })
        }
        if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
            throw new ActivepiecesError({
                code: ErrorCode.INVALID_BEARER_TOKEN,
                params: { message: 'Invalid API key' },
            })
        }
        // Fire-and-forget lastUsedAt touch.
        floByteApiKeyRepo()
            .update(row.id, { lastUsedAt: new Date().toISOString() })
            .catch(() => {})
        return {
            id: row.id,
            platformId: row.platformId,
            projectIds: row.projectIds ?? [],
            locationId: row.locationId ?? null,
            permissions: row.permissions ?? [],
            rateLimitPerMinute: row.rateLimitPerMinute ?? null,
        }
    },

    async list({ platformId, projectId }: ListParams): Promise<SeekPage<ApiKey>> {
        let data = await floByteApiKeyRepo().findBy({ platformId })
        if (projectId) {
            data = data.filter(
                (k) => !k.projectIds || k.projectIds.length === 0 || k.projectIds.includes(projectId),
            )
        }
        return { data, next: null, previous: null }
    },

    async update(
        params: {
            id: string
            platformId: string
            request: UpdateApiKeyRequest
            log: FastifyBaseLogger
        },
    ): Promise<ApiKey> {
        const existing = await floByteApiKeyRepo().findOneBy({
            id: params.id,
            platformId: params.platformId,
        })
        if (!existing) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `api key with id ${params.id} not found` },
            })
        }
        const updates: Partial<ApiKey> = {}
        if (params.request.displayName !== undefined) updates.displayName = params.request.displayName
        if (params.request.permissions !== undefined) updates.permissions = params.request.permissions
        if (params.request.locationId !== undefined) updates.locationId = params.request.locationId
        if (params.request.rateLimitPerMinute !== undefined) updates.rateLimitPerMinute = params.request.rateLimitPerMinute
        await floByteApiKeyRepo().update(params.id, updates)
        params.log.info({ apiKeyId: params.id }, 'API key updated')
        return floByteApiKeyRepo().findOneByOrFail({ id: params.id })
    },

    /**
     * Soft revoke — sets status=revoked + records audit fields. Preserves the
     * row so audit trails keep working.
     */
    async revoke(params: {
        id: string
        platformId: string
        revokedByUserId: string | null
        userEmail?: string
    }): Promise<void> {
        const apiKey = await floByteApiKeyRepo().findOneBy({
            platformId: params.platformId,
            id: params.id,
        })
        if (isNil(apiKey)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `api key with id ${params.id} not found` },
            })
        }
        await floByteApiKeyRepo().update(params.id, {
            status: ApiKeyStatus.REVOKED,
            revokedAt: new Date().toISOString(),
            revokedByUserId: params.revokedByUserId ?? null,
        } as Partial<ApiKey>)
        emitFloByteEvent({
            name: FloByteEventName.API_KEY_DELETED,
            platformId: params.platformId,
            userEmail: params.userEmail,
            data: { displayName: apiKey.displayName },
        })
    },

    /**
     * Hard delete — preserved for platform admins who want keys completely
     * removed from the DB. Use `revoke()` for the soft-delete path.
     */
    async delete({ platformId, id, userEmail }: DeleteParams): Promise<void> {
        const apiKey = await floByteApiKeyRepo().findOneBy({ platformId, id })
        if (isNil(apiKey)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `api key with id ${id} not found` },
            })
        }
        await floByteApiKeyRepo().delete({ platformId, id })
        emitFloByteEvent({
            name: FloByteEventName.API_KEY_DELETED,
            platformId,
            userEmail,
            data: { displayName: apiKey.displayName },
        })
    },
}

export function generateApiKey() {
    const secretValue = secureApId(API_KEY_TOKEN_LENGTH - 3)
    const secretKey = `sk-${secretValue}`
    return {
        secret: secretKey,
        secretHashed: cryptoUtils.hashSHA256(secretKey),
        secretTruncated: secretKey.slice(-4),
    }
}

/**
 * Scope assertion helper. Throws AUTHORIZATION if the required permission
 * is not in the granted list. Callers handle the HTTP mapping.
 */
export function assertApiKeyScope(granted: string[], required: string): void {
    if (granted.length === 0) {
        // Empty permissions = full access (backward compat for legacy keys).
        return
    }
    if (granted.includes(required)) return
    throw new ActivepiecesError({
        code: ErrorCode.AUTHORIZATION,
        params: { message: `API key is missing required scope: ${required}` },
    })
}

type AddParams = {
    platformId: string
    displayName: string
    userEmail?: string
    createdByUserId?: string
    permissions?: string[]
    projectIds?: string[]
    locationId?: string | null
    rateLimitPerMinute?: number | null
    expiresAt?: string | null
}

type DeleteParams = {
    id: string
    platformId: string
    userEmail?: string
}

type ListParams = {
    platformId: string
    projectId?: string
}
