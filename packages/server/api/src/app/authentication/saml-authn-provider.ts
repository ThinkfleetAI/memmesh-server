import * as samlify from 'samlify'
import * as validator from '@authenio/samlify-node-xmllint'
import { SAMLAuthnProviderConfig } from '@activepieces/shared'
import { domainHelper } from '../helper/domain-helper'
import { platformService } from '../platform/platform.service'

samlify.setSchemaValidator(validator)

type SamlUserClaims = {
    email: string
    firstName: string
    lastName: string
}

const SAML_CLAIM_SCHEMAS = {
    email: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress',
    firstName: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname',
    lastName: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname',
}

async function getSamlConfig(platformId: string): Promise<SAMLAuthnProviderConfig> {
    const platform = await platformService.getOneOrThrow(platformId)
    const samlConfig = platform.federatedAuthProviders?.saml
    if (!samlConfig) {
        throw new Error('SAML is not configured for this platform')
    }
    return samlConfig
}

async function buildSpEntityId(platformId: string): Promise<string> {
    return domainHelper.getPublicApiUrl({
        path: '/v1/authn/saml/metadata',
        platformId,
    })
}

async function buildAcsUrl(platformId: string): Promise<string> {
    return domainHelper.getPublicApiUrl({
        path: '/v1/authn/saml/acs',
        platformId,
    })
}

function createIdp(config: SAMLAuthnProviderConfig): samlify.IdentityProviderInstance {
    if (config.idpMetadata) {
        return samlify.IdentityProvider({
            metadata: config.idpMetadata,
        })
    }
    return samlify.IdentityProvider({
        signingCert: config.idpCertificate,
    })
}

function createSp(entityId: string, acsUrl: string): samlify.ServiceProviderInstance {
    return samlify.ServiceProvider({
        entityID: entityId,
        assertionConsumerService: [{
            Binding: samlify.Constants.namespace.binding.post,
            Location: acsUrl,
        }],
        nameIDFormat: [samlify.Constants.namespace.format.emailAddress],
    })
}

function extractAttribute(attributes: Record<string, unknown>, key: string): string | undefined {
    // Try the full schema URI first, then the short name
    const value = attributes[key] ?? attributes[SAML_CLAIM_SCHEMAS[key as keyof typeof SAML_CLAIM_SCHEMAS]]
    if (Array.isArray(value)) {
        return value[0] as string | undefined
    }
    return value as string | undefined
}

export const samlAuthnProvider = {
    async isConfigured(platformId: string | undefined): Promise<boolean> {
        if (!platformId) {
            return false
        }
        try {
            const platform = await platformService.getOneOrThrow(platformId)
            return platform.federatedAuthProviders?.saml != null
        }
        catch {
            return false
        }
    },

    async buildLoginUrl(platformId: string): Promise<string> {
        const config = await getSamlConfig(platformId)
        const entityId = await buildSpEntityId(platformId)
        const acsUrl = await buildAcsUrl(platformId)

        const idp = createIdp(config)
        const sp = createSp(entityId, acsUrl)

        const { context } = sp.createLoginRequest(idp, 'redirect')
        return context
    },

    async handleAcsCallback(platformId: string, samlResponseBody: Record<string, string>): Promise<SamlUserClaims> {
        const config = await getSamlConfig(platformId)
        const entityId = await buildSpEntityId(platformId)
        const acsUrl = await buildAcsUrl(platformId)

        const idp = createIdp(config)
        const sp = createSp(entityId, acsUrl)

        const parseResult = await sp.parseLoginResponse(idp, 'post', {
            body: samlResponseBody,
        })

        const attributes: Record<string, unknown> = parseResult.extract?.attributes ?? {}
        const nameID: string | undefined = parseResult.extract?.nameID

        const email = extractAttribute(attributes, 'email')
            ?? extractAttribute(attributes, SAML_CLAIM_SCHEMAS.email)
            ?? nameID

        if (!email) {
            throw new Error('SAML assertion does not contain an email claim or NameID')
        }

        return {
            email,
            firstName: extractAttribute(attributes, 'firstName')
                ?? extractAttribute(attributes, SAML_CLAIM_SCHEMAS.firstName)
                ?? '',
            lastName: extractAttribute(attributes, 'lastName')
                ?? extractAttribute(attributes, SAML_CLAIM_SCHEMAS.lastName)
                ?? '',
        }
    },

    async getSpMetadata(platformId: string): Promise<string> {
        const entityId = await buildSpEntityId(platformId)
        const acsUrl = await buildAcsUrl(platformId)
        const sp = createSp(entityId, acsUrl)
        return sp.getMetadata()
    },
}
