import { securityAccess } from '@activepieces/server-shared'
import { ApId, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { complianceService } from './compliance-service'

/**
 * Platform-admin GDPR surface, keyed on a platform `userId`.
 *
 *   POST /export   Art. 15 — full data bundle for the user
 *   POST /erase    Art. 17 — hard-delete derived memory, anonymize PII
 *
 * Powers the platform Security → Compliance page.
 */
export const complianceController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/export', ExportRequest, async (req) => {
        return complianceService(req.log).exportUserData({
            userId: req.body.userId,
            platformId: req.principal.platform.id,
        })
    })

    app.post('/erase', EraseRequest, async (req) => {
        return complianceService(req.log).eraseUserData({
            userId: req.body.userId,
            platformId: req.principal.platform.id,
        })
    })
}

const security = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const ExportRequest = {
    ...security,
    schema: {
        tags: ['compliance'],
        description: 'Export all data for a user (GDPR Article 15 — Right of Access).',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({ userId: ApId }),
    },
}

const EraseRequest = {
    ...security,
    schema: {
        tags: ['compliance'],
        description: 'Erase/anonymize all data for a user (GDPR Article 17 — Right to Erasure). Hard-deletes derived memory, anonymizes account + contact PII.',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({ userId: ApId }),
    },
}
