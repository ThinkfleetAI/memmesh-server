import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Secrets for live-brain connectors (design-doc §11.5). A connector references a
 * secret; a provider resolves the reference to the actual value at fetch time.
 *
 * Phase A ships the INTERNAL provider — an encrypted store in our DB. External
 * providers (AWS Secrets Manager via IAM role assumption, Vault, GCP, Azure) are
 * Phase B adapters behind the same SecretRef.
 */
export enum SecretProviderType {
    INTERNAL = 'internal',   // our encrypted store
    AWS_SM = 'aws_sm',       // AWS Secrets Manager (Phase B)
    VAULT = 'vault',         // HashiCorp Vault (Phase B)
    GCP_SM = 'gcp_sm',       // GCP Secret Manager (Phase B)
    AZURE_KV = 'azure_kv',   // Azure Key Vault (Phase B)
}

/** What credential shape the secret holds — maps to a connector ConnectorSecret. */
export enum SecretType {
    API_KEY = 'api_key',
    BEARER_TOKEN = 'bearer_token',
    BASIC_AUTH = 'basic_auth',
    OAUTH2 = 'oauth2',
}

/**
 * A reference to a secret, resolved by the matching provider. For 'internal',
 * `ref` is the platform_secret id. For external providers, `ref` is the secret
 * name/ARN/path and `config` carries provider-specific access details (region,
 * roleArn, mount, …) — never the secret value itself.
 */
export const SecretRef = Type.Object({
    provider: Type.Enum(SecretProviderType),
    ref: Type.String(),
    config: Type.Optional(Type.Record(Type.String(), Type.String())),
})
export type SecretRef = Static<typeof SecretRef>

/** Stored secret METADATA. The value is NEVER part of this shape — write-only. */
export const PlatformSecret = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: Nullable(ApId),
    name: Type.String(),
    secretType: Type.Enum(SecretType),
    provider: Type.Enum(SecretProviderType),
    /** The user who created it (per-user ownership; null for machine/service). */
    ownerId: Nullable(ApId),
})
export type PlatformSecret = Static<typeof PlatformSecret>

/**
 * A secret plus its decrypted value. Returned ONLY by the explicit,
 * permission-gated human reveal route (READ_SECRETS) — never by list, and never
 * to a machine principal.
 */
export const PlatformSecretWithValue = Type.Composite([
    PlatformSecret,
    Type.Object({ value: Type.Record(Type.String(), Type.String()) }),
])
export type PlatformSecretWithValue = Static<typeof PlatformSecretWithValue>

/**
 * Create a secret. `value` is the raw credential fields (e.g. { apiKey } or
 * { username, password }); it is encrypted at rest and never returned by any
 * read API. For external providers, `value` is omitted and `externalRef` points
 * at the customer's manager.
 */
export const CreateSecretRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    secretType: Type.Enum(SecretType),
    provider: Type.Optional(Type.Enum(SecretProviderType)),
    value: Type.Optional(Type.Record(Type.String(), Type.String())),
    externalRef: Type.Optional(SecretRef),
})
export type CreateSecretRequest = Static<typeof CreateSecretRequest>
