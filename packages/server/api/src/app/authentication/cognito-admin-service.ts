import {
    CognitoIdentityProviderClient,
    SetUserPoolMfaConfigCommand,
    GetUserPoolMfaConfigCommand,
    CreateIdentityProviderCommand,
    UpdateIdentityProviderCommand,
    DeleteIdentityProviderCommand,
    ListIdentityProvidersCommand,
    DescribeIdentityProviderCommand,
    AdminSetUserMFAPreferenceCommand,
    IdentityProviderTypeType,
} from '@aws-sdk/client-cognito-identity-provider'
import { system } from '../helper/system/system'
import { AppSystemProp } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'

/**
 * Cognito Admin Service — manages MFA and SSO configuration
 * through the Cognito User Pool Admin API.
 *
 * Uses the OIDC issuer URL to extract the User Pool ID.
 * AWS credentials come from the environment (IAM role or env vars).
 */

function getUserPoolId(): string | null {
    const issuer = system.get(AppSystemProp.OIDC_ISSUER)
    if (!issuer) return null
    // Extract pool ID from issuer URL: https://cognito-idp.{region}.amazonaws.com/{poolId}
    const match = issuer.match(/cognito-idp\.([^.]+)\.amazonaws\.com\/(.+)/)
    if (!match) return null
    return match[2]
}

function getRegion(): string {
    const issuer = system.get(AppSystemProp.OIDC_ISSUER) ?? ''
    const match = issuer.match(/cognito-idp\.([^.]+)\.amazonaws\.com/)
    return match?.[1] ?? 'us-east-2'
}

function getClient(): CognitoIdentityProviderClient {
    return new CognitoIdentityProviderClient({ region: getRegion() })
}

export const cognitoAdminService = (log: FastifyBaseLogger) => ({

    isConfigured(): boolean {
        return getUserPoolId() !== null
    },

    // ─── MFA ────────────────────────────────────────────────────────────

    async getMfaConfig(): Promise<{
        mfaEnabled: boolean
        mfaConfiguration: string
        softwareTokenEnabled: boolean
        smsEnabled: boolean
    }> {
        const poolId = getUserPoolId()
        if (!poolId) {
            return { mfaEnabled: false, mfaConfiguration: 'OFF', softwareTokenEnabled: false, smsEnabled: false }
        }

        const client = getClient()
        const result = await client.send(new GetUserPoolMfaConfigCommand({
            UserPoolId: poolId,
        }))

        return {
            mfaEnabled: result.MfaConfiguration !== 'OFF',
            mfaConfiguration: result.MfaConfiguration ?? 'OFF',
            softwareTokenEnabled: result.SoftwareTokenMfaConfiguration?.Enabled ?? false,
            smsEnabled: result.SmsMfaConfiguration?.SmsConfiguration !== undefined,
        }
    },

    async setMfaConfig(params: {
        mfaConfiguration: 'OFF' | 'ON' | 'OPTIONAL'
        enableSoftwareToken: boolean
    }): Promise<void> {
        const poolId = getUserPoolId()
        if (!poolId) throw new Error('Cognito not configured')

        const client = getClient()
        await client.send(new SetUserPoolMfaConfigCommand({
            UserPoolId: poolId,
            MfaConfiguration: params.mfaConfiguration,
            SoftwareTokenMfaConfiguration: {
                Enabled: params.enableSoftwareToken,
            },
        }))

        log.info({
            poolId,
            mfaConfiguration: params.mfaConfiguration,
            softwareToken: params.enableSoftwareToken,
        }, 'Cognito MFA configuration updated')
    },

    // ─── Enterprise SSO (Identity Providers) ────────────────────────────

    async listIdentityProviders(): Promise<Array<{
        providerName: string
        providerType: string
        lastModifiedDate?: Date
        creationDate?: Date
    }>> {
        const poolId = getUserPoolId()
        if (!poolId) return []

        const client = getClient()
        const result = await client.send(new ListIdentityProvidersCommand({
            UserPoolId: poolId,
            MaxResults: 50,
        }))

        return (result.Providers ?? []).map(p => ({
            providerName: p.ProviderName ?? '',
            providerType: p.ProviderType ?? '',
            lastModifiedDate: p.LastModifiedDate,
            creationDate: p.CreationDate,
        }))
    },

    async getIdentityProvider(providerName: string): Promise<{
        providerName: string
        providerType: string
        providerDetails: Record<string, string>
        attributeMapping: Record<string, string>
        idpIdentifiers: string[]
    } | null> {
        const poolId = getUserPoolId()
        if (!poolId) return null

        try {
            const client = getClient()
            const result = await client.send(new DescribeIdentityProviderCommand({
                UserPoolId: poolId,
                ProviderName: providerName,
            }))

            const provider = result.IdentityProvider
            return {
                providerName: provider?.ProviderName ?? '',
                providerType: provider?.ProviderType ?? '',
                providerDetails: provider?.ProviderDetails ?? {},
                attributeMapping: provider?.AttributeMapping ?? {},
                idpIdentifiers: provider?.IdpIdentifiers ?? [],
            }
        }
        catch {
            return null
        }
    },

    async createIdentityProvider(params: {
        providerName: string
        providerType: 'SAML' | 'OIDC'
        providerDetails: Record<string, string>
        attributeMapping?: Record<string, string>
        idpIdentifiers?: string[]
    }): Promise<void> {
        const poolId = getUserPoolId()
        if (!poolId) throw new Error('Cognito not configured')

        const client = getClient()
        await client.send(new CreateIdentityProviderCommand({
            UserPoolId: poolId,
            ProviderName: params.providerName,
            ProviderType: params.providerType as IdentityProviderTypeType,
            ProviderDetails: params.providerDetails,
            AttributeMapping: params.attributeMapping ?? {
                email: 'email',
                given_name: 'firstName',
                family_name: 'lastName',
            },
            IdpIdentifiers: params.idpIdentifiers,
        }))

        log.info({
            poolId,
            providerName: params.providerName,
            providerType: params.providerType,
        }, 'Cognito identity provider created')
    },

    async updateIdentityProvider(params: {
        providerName: string
        providerDetails?: Record<string, string>
        attributeMapping?: Record<string, string>
        idpIdentifiers?: string[]
    }): Promise<void> {
        const poolId = getUserPoolId()
        if (!poolId) throw new Error('Cognito not configured')

        const client = getClient()
        await client.send(new UpdateIdentityProviderCommand({
            UserPoolId: poolId,
            ProviderName: params.providerName,
            ProviderDetails: params.providerDetails,
            AttributeMapping: params.attributeMapping,
            IdpIdentifiers: params.idpIdentifiers,
        }))

        log.info({ poolId, providerName: params.providerName }, 'Cognito identity provider updated')
    },

    async deleteIdentityProvider(providerName: string): Promise<void> {
        const poolId = getUserPoolId()
        if (!poolId) throw new Error('Cognito not configured')

        const client = getClient()
        await client.send(new DeleteIdentityProviderCommand({
            UserPoolId: poolId,
            ProviderName: providerName,
        }))

        log.info({ poolId, providerName }, 'Cognito identity provider deleted')
    },
})
