import { securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ChargeableAction,
    ChargeableActionCategory,
    ErrorCode,
    PrincipalType,
    UpsertChargeableActionRequest,
    UserPrincipal,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { chargeableActionService } from './chargeable-action.service'

/**
 * REST surface for chargeable actions.
 *
 * - GET /                — public to authenticated users; lets the UI render
 *                          retail prices in cost-confirmation modals.
 * - GET /:slug           — same.
 * - POST /  (super admin)— upsert a row (change pricing, toggle enabled).
 *
 * No vendor cost is hidden — tenants don't need to know our cost basis,
 * but it's not exactly secret either. If we want to hide it later we can
 * filter the response for non-super-admin callers.
 */
export const chargeableActionController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/', {
        config: {
            security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
        },
        schema: {
            tags: ['chargeable-actions'],
            description: 'List all chargeable actions and their retail prices.',
            querystring: Type.Object({
                category: Type.Optional(Type.Enum(ChargeableActionCategory)),
                enabled: Type.Optional(Type.Boolean()),
            }),
            response: { 200: Type.Array(ChargeableAction) },
        },
    }, async (req) => {
        return chargeableActionService(req.log).list({
            category: req.query.category,
            enabled: req.query.enabled,
        })
    })

    app.get('/:slug', {
        config: {
            security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
        },
        schema: {
            tags: ['chargeable-actions'],
            description: 'Get a chargeable action by slug.',
            params: Type.Object({ slug: Type.String() }),
            response: { 200: ChargeableAction },
        },
    }, async (req) => {
        const row = await chargeableActionService(req.log).getBySlug(req.params.slug)
        if (!row) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: req.params.slug, entityType: 'ChargeableAction' },
            })
        }
        return row
    })

    app.post('/', {
        config: {
            security: securityAccess.publicPlatform([PrincipalType.USER]),
        },
        schema: {
            tags: ['chargeable-actions'],
            description: 'Upsert a chargeable action (super admin only).',
            body: UpsertChargeableActionRequest,
            response: { 200: ChargeableAction },
        },
        preHandler: async (req) => {
            const principal = req.principal as UserPrincipal
            if (!principal?.isSuperAdmin) {
                throw new ActivepiecesError({
                    code: ErrorCode.AUTHORIZATION,
                    params: { message: 'Super admin required' },
                })
            }
        },
    }, async (req) => {
        return chargeableActionService(req.log).upsert(req.body)
    })
}
