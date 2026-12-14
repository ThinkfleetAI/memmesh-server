import { ActivepiecesError, ErrorCode, SecretProviderType, SecretRef, SecretType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { ConnectorSecret } from '../chatbot/agent-memory/connector-http'
import { secretManagerService } from './secret-manager-service'

/**
 * Map a resolved secret's raw fields → the connector ConnectorSecret shape, by
 * type. Pure and testable. The raw value's keys are the credential fields the
 * customer stored (e.g. { apiKey } or { username, password }).
 */
export function secretValueToConnectorSecret(secretType: SecretType, value: Record<string, string>): ConnectorSecret {
    switch (secretType) {
        case SecretType.API_KEY:
            return { apiKey: value.apiKey ?? value.key ?? value.token }
        case SecretType.BEARER_TOKEN:
            return { bearerToken: value.bearerToken ?? value.token }
        case SecretType.BASIC_AUTH:
            return { username: value.username, password: value.password }
        case SecretType.OAUTH2:
            return { accessToken: value.accessToken ?? value.access_token }
        default:
            return {}
    }
}

/**
 * Resolve a SecretRef → a ConnectorSecret at fetch time (design-doc §11.5).
 * Phase A implements the INTERNAL provider; external providers (AWS SM via IAM
 * role assumption, Vault, GCP, Azure) throw until their Phase B adapter lands.
 * The resolved value is returned to the caller and never persisted or logged.
 */
export async function resolveSecret(
    log: FastifyBaseLogger,
    params: { secretRef: SecretRef, platformId: string },
): Promise<ConnectorSecret> {
    const { secretRef, platformId } = params
    if (secretRef.provider !== SecretProviderType.INTERNAL) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Secret provider '${secretRef.provider}' is not supported yet (Phase B).` },
        })
    }
    const svc = secretManagerService(log)
    const meta = await svc.getMetadata({ platformId, id: secretRef.ref })
    if (!meta) {
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'platform_secret', entityId: secretRef.ref } })
    }
    const value = await svc.getDecryptedValue({ platformId, id: secretRef.ref })
    return secretValueToConnectorSecret(meta.secretType as SecretType, value)
}
