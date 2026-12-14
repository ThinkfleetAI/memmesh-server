import {
    ActivepiecesError,
    apId,
    CreateSecretRequest,
    ErrorCode,
    isNil,
    PlatformSecret,
    PlatformSecretWithValue,
    SecretProviderType,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { encryptUtils, EncryptedObject } from '../helper/encryption'
import { SecretRef } from '@activepieces/shared'
import { PlatformSecretEntity } from './platform-secret-entity'

type SecretRow = PlatformSecret & { ciphertext: EncryptedObject | null, externalRef: SecretRef | null }

const secretRepo = repoFactory<SecretRow>(PlatformSecretEntity)

/** Strip write-only material — the ONLY shape a client ever sees. */
function toMetadata(row: SecretRow): PlatformSecret {
    const { ciphertext: _c, externalRef: _e, ...meta } = row
    return meta
}

/**
 * Internal secrets manager (design-doc §11.5, Phase A). Values are encrypted at
 * rest and NEVER returned by a read path — only `getDecryptedValue` (internal,
 * called by the connector-refresh) decrypts, and it is not exposed as a route.
 */
export const secretManagerService = (log: FastifyBaseLogger) => ({
    async create({ platformId, projectId, ownerId, request }: {
        platformId: string
        projectId: string | null
        ownerId: string | null
        request: CreateSecretRequest
    }): Promise<PlatformSecret> {
        const provider = request.provider ?? SecretProviderType.INTERNAL

        if (provider === SecretProviderType.INTERNAL) {
            if (isNil(request.value) || Object.keys(request.value).length === 0) {
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: { message: 'An internal secret requires a value.' },
                })
            }
        }
        else if (isNil(request.externalRef)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `A ${provider} secret requires an externalRef (we never store the raw value).` },
            })
        }

        // Encrypt the value for internal secrets; external secrets store only the
        // reference to the customer's manager, never the credential itself.
        const ciphertext = provider === SecretProviderType.INTERNAL && request.value
            ? await encryptUtils.encryptObject(request.value)
            : null

        const row = await secretRepo().save({
            id: apId(),
            platformId,
            projectId,
            name: request.name,
            secretType: request.secretType,
            provider,
            ownerId,
            ciphertext,
            externalRef: request.externalRef ?? null,
        } as SecretRow)
        log.info({ platformId, projectId, secretId: row.id, provider }, 'secret created')
        return toMetadata(row)
    },

    async list({ platformId, projectId }: { platformId: string, projectId: string | null }): Promise<PlatformSecret[]> {
        const rows = await secretRepo().findBy(projectId ? { platformId, projectId } : { platformId })
        return rows.map(toMetadata)
    },

    async delete({ platformId, id }: { platformId: string, id: string }): Promise<void> {
        await secretRepo().delete({ platformId, id })
    },

    /**
     * Human reveal — decrypt and return an internal secret's value alongside its
     * metadata. Distinct from `getDecryptedValue` (connector-refresh): this is
     * the explicit, permission-gated (READ_SECRETS) copy-my-own-credential path
     * for the management UI. Only ever wired to a route for USER principals.
     */
    async reveal({ platformId, id }: { platformId: string, id: string }): Promise<PlatformSecretWithValue> {
        const row = await secretRepo().findOneBy({ platformId, id })
        if (isNil(row)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'platform_secret', entityId: id } })
        }
        if (row.provider !== SecretProviderType.INTERNAL || isNil(row.ciphertext)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `Secret ${id} has no locally stored value to reveal (external provider).` },
            })
        }
        const value = await encryptUtils.decryptObject<Record<string, string>>(row.ciphertext)
        return { ...toMetadata(row), value }
    },

    /**
     * INTERNAL ONLY — decrypt an internal secret's value. Called by the connector
     * refresh path via the secret provider; NEVER wired to an HTTP route.
     */
    async getDecryptedValue({ platformId, id }: { platformId: string, id: string }): Promise<Record<string, string>> {
        const row = await secretRepo().findOneBy({ platformId, id })
        if (isNil(row)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'platform_secret', entityId: id } })
        }
        if (row.provider !== SecretProviderType.INTERNAL || isNil(row.ciphertext)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `Secret ${id} is not an internal secret; resolve it via its external provider.` },
            })
        }
        return encryptUtils.decryptObject<Record<string, string>>(row.ciphertext)
    },

    async getMetadata({ platformId, id }: { platformId: string, id: string }): Promise<{ provider: SecretProviderType, secretType: string, externalRef: SecretRef | null } | null> {
        const row = await secretRepo().findOneBy({ platformId, id })
        return isNil(row) ? null : { provider: row.provider, secretType: row.secretType, externalRef: row.externalRef }
    },
})
