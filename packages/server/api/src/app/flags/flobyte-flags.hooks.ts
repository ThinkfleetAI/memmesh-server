import { AppSystemProp } from '@activepieces/server-shared'
import {
    ApEdition,
    ApFlagId,
    isNil,
    PrincipalType,
    ThirdPartyAuthnProviderEnum,
    UserPrincipal,
} from '@activepieces/shared'
import { FastifyRequest } from 'fastify'
import { FlagsServiceHooks } from './flags.hooks'
import { system } from '../helper/system/system'
import { platformService } from '../platform/platform.service'
import { platformUtils } from '../platform/platform.utils'
import { userService } from '../user/user-service'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { federatedAuthnService } from '../authentication/federated-authn-service'
import { oidcAuthnProvider } from '../authentication/oidc-authn-provider'
import { domainHelper } from '../helper/domain-helper'
import { appearanceHelper } from '../helper/appearance-helper'

type FlagMap = Record<string, string | boolean | number | Record<string, unknown>>

function extractPlatformId(req: FastifyRequest): string | null {
    const principal = req.principal
    if (!principal) return null
    if (principal.type === PrincipalType.UNKNOWN || principal.type === PrincipalType.WORKER) {
        return null
    }
    return principal.platform.id
}

function buildAuthProvidersMap(fedProviders: { google?: unknown; saml?: unknown; oidc?: unknown }): Record<string, boolean> {
    return {
        [ThirdPartyAuthnProviderEnum.GOOGLE]: fedProviders.google != null,
        [ThirdPartyAuthnProviderEnum.SAML]: fedProviders.saml != null,
        [ThirdPartyAuthnProviderEnum.OIDC]: fedProviders.oidc != null || oidcAuthnProvider.isConfigured(),
    }
}

async function computePlatformUrls(pid: string): Promise<Pick<FlagMap,
    typeof ApFlagId.PUBLIC_URL |
    typeof ApFlagId.SAML_AUTH_ACS_URL |
    typeof ApFlagId.WEBHOOK_URL_PREFIX
>> {
    const [publicUrl, samlAcsUrl, webhookPrefix] = await Promise.all([
        domainHelper.getPublicUrl({ path: '', platformId: pid }),
        domainHelper.getInternalApiUrl({ path: '/v1/authn/saml/acs', platformId: pid }),
        domainHelper.getPublicApiUrl({ path: '/v1/webhooks', platformId: pid }),
    ])
    return {
        [ApFlagId.PUBLIC_URL]: publicUrl,
        [ApFlagId.SAML_AUTH_ACS_URL]: samlAcsUrl,
        [ApFlagId.WEBHOOK_URL_PREFIX]: webhookPrefix,
    }
}

function parseSuperAdminList(): string[] {
    const raw = system.get(AppSystemProp.SUPER_ADMIN_EMAIL) ?? ''
    return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
}

async function determineSuperAdminStatus(req: FastifyRequest): Promise<boolean> {
    // Use global logger because /v1/flags has logLevel: 'silent' which
    // suppresses req.log output.
    const log = system.globalLogger()
    if (req.principal?.type !== PrincipalType.USER) {
        log.info({ principalType: req.principal?.type }, 'superAdmin: skipping, principal not USER')
        return false
    }
    const allowedEmails = parseSuperAdminList()
    if (allowedEmails.length === 0) {
        log.warn('superAdmin: allowedEmails list is empty (SUPER_ADMIN_EMAIL env var unset?)')
        return false
    }
    try {
        const principal = req.principal as UserPrincipal
        const usr = await userService.getOneOrFail({ id: principal.id })
        const ident = await userIdentityService(log).getOneOrFail({ id: usr.identityId })
        const isMatch = allowedEmails.includes(ident.email.toLowerCase())
        log.info({
            principalId: principal.id,
            identityId: usr.identityId,
            email: ident.email,
            emailLower: ident.email.toLowerCase(),
            allowedEmails,
            isMatch,
        }, 'superAdmin: check result')
        return isMatch
    }
    catch (err) {
        log.error({ err, principalId: req.principal.id }, 'superAdmin: lookup threw')
        return false
    }
}

export const enterpriseFlagsHooks: FlagsServiceHooks = {
    async modify({ flags, request }) {
        const log = system.globalLogger()
        const result: FlagMap = { ...flags }

        result[ApFlagId.FLOW_CANVAS_ENABLED] = process.env.FLOW_CANVAS_ENABLED === 'true'

        const pid = extractPlatformId(request) ?? await platformUtils.getPlatformIdForRequest(request)
        const currentEdition = system.getEdition()
        log.info({
            pid,
            principalType: request.principal?.type,
            principalId: request.principal?.id,
            host: request.headers.host,
        }, 'superAdmin: flags.modify entry')

        if (isNil(pid)) {
            log.warn({ host: request.headers.host }, 'superAdmin: pid is nil, short-circuiting')
            if (currentEdition === ApEdition.CLOUD) {
                result[ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP] = {
                    [ThirdPartyAuthnProviderEnum.GOOGLE]: true,
                }
            }
            return result
        }

        const [platformData, platformPlanData] = await Promise.all([
            platformService.getOneOrThrow(pid),
            platformService.getOneWithPlanOrThrow(pid),
        ])

        result[ApFlagId.CAN_CONFIGURE_AI_PROVIDER] = currentEdition !== ApEdition.CLOUD
        result[ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP] = buildAuthProvidersMap(
            platformData.federatedAuthProviders,
        )
        result[ApFlagId.EMAIL_AUTH_ENABLED] = platformData.emailAuthEnabled
        result[ApFlagId.CLOUD_AUTH_ENABLED] = platformData.cloudAuthEnabled

        const { plan } = platformPlanData
        result[ApFlagId.SHOW_POWERED_BY_IN_FORM] = plan.showPoweredBy
        result[ApFlagId.SHOW_COMMUNITY] = plan.showPoweredBy
        result[ApFlagId.SHOW_BADGES] = !plan.embeddingEnabled
        result[ApFlagId.SHOW_BILLING_PAGE] = flags[ApFlagId.SHOW_BILLING_PAGE] && !platformUtils.isCustomerOnDedicatedDomain(platformPlanData)

        const platformTheme = await appearanceHelper.getTheme({ platformId: pid })
        if (platformTheme) {
            result[ApFlagId.THEME] = platformTheme as Record<string, unknown>
        }

        const urlOverrides = await computePlatformUrls(pid)
        Object.assign(result, urlOverrides)

        result[ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL] =
            await federatedAuthnService(request.log).getThirdPartyRedirectUrl(pid)

        result[ApFlagId.IS_SUPER_ADMIN] = await determineSuperAdminStatus(request)

        return result
    },
}
