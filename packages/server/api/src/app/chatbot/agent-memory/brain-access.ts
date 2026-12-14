import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyRequest } from 'fastify'

import { brainService } from '../../brain/brain-service'
import { memoryAuditService } from './memory-audit-service'

/**
 * Brain access enforcement for the REST memory surfaces.
 *
 * # The gap this closes
 *
 * The MCP path is isolated by CONSTRUCTION: `brainId` is bound when the
 * per-brain server is built and closed over by the handlers, and no tool schema
 * accepts it — so a client connected to brain A cannot ask for brain B. There
 * is no check to forget because there is no way to express the question.
 *
 * REST had the opposite shape. `brainId` arrived from `req.query` / `req.body`
 * on at least six handlers and went straight into the retrieval filter, and no
 * brain-access assertion existed anywhere in the codebase. Any caller
 * authenticated to a project could name any brain and read it.
 *
 * That was arguably a filter rather than a hole while every brain in a project
 * shared one owner. It stops being one the moment departments are modelled as
 * brains, which is the obvious implementation of per-department memory — at
 * which point "pass a different id" is a lateral read across an org boundary.
 *
 * # One rule, not a second one
 *
 * Enforcement delegates to `brainService.resolveForConsumption`, which is what
 * the MCP consumption path already uses: owner, or PUBLISHED + PUBLIC, plus an
 * active subscription or a Lago entitlement for a paid brain. Re-deriving that
 * here would produce two answers to "may this caller read this brain" and,
 * eventually, two different ones.
 *
 * # Why a hook rather than a call at each handler
 *
 * A per-handler call is a control you can forget, and the failure is silent —
 * a new endpoint that reads `brainId` is unguarded and looks fine. Registered
 * as a `preHandler` inside the plugin, this covers every route the plugin
 * declares, including ones written later.
 *
 * # Denials are evidence
 *
 * Both outcomes are audited, because an isolation boundary nobody can prove
 * held is not an isolation boundary. A denial is the more interesting record of
 * the two: it is the only trace that someone reached across a boundary.
 *
 * The audit write inherits `memoryAuditService`'s fire-and-forget contract — a
 * failed write degrades observability rather than failing the request. That is
 * the right trade for a read log and a debatable one for a security decision;
 * it is called out here rather than quietly changed, because making it blocking
 * means an audit-table problem becomes an API outage.
 */

/** Pull a brain id off whichever part of the request carries it. Exported for test. */
export function requestedBrainId(req: FastifyRequest): string | undefined {
    const fromQuery = (req.query as { brainId?: unknown } | undefined)?.brainId
    if (typeof fromQuery === 'string' && fromQuery.length > 0) {
        return fromQuery
    }
    const fromBody = (req.body as { brainId?: unknown } | undefined)?.brainId
    if (typeof fromBody === 'string' && fromBody.length > 0) {
        return fromBody
    }
    return undefined
}

export type BrainAccessDecision = {
    brainId: string
    allowed: boolean
    /** Error code when denied — `not_found`, `authorization`, `entitlement`. */
    reason?: string
}

/**
 * Assert the caller may read `brainId`, and record the decision either way.
 *
 * Returns the decision so a caller that wants to degrade rather than fail (a
 * federated search over several brains, say) can drop one brain without
 * erroring the whole call. The hook below re-throws instead.
 */
export async function checkBrainAccess(
    log: FastifyBaseLogger,
    params: {
        brainId: string
        platformId: string
        projectId: string
        actor: string
        surface: string
    },
): Promise<BrainAccessDecision> {
    const { brainId, platformId, projectId, actor, surface } = params
    try {
        await brainService(log).resolveForConsumption({
            brainId,
            callerProjectId: projectId,
            callerPlatformId: platformId,
        })
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'brain_access',
            scope: brainId,
            metadata: { decision: 'allowed', surface },
        })
        return { brainId, allowed: true }
    }
    catch (err) {
        // Map to a stable, queryable reason. The thrown error still carries the
        // detail; this is the dimension a compliance query groups by.
        const code = err instanceof ActivepiecesError ? err.error.code : undefined
        const reason = code === ErrorCode.ENTITY_NOT_FOUND
            ? 'not_found'
            : code === ErrorCode.AUTHORIZATION
                ? 'authorization'
                : code === ErrorCode.FEATURE_DISABLED
                    ? 'entitlement'
                    : 'error'
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'brain_access_denied',
            scope: brainId,
            metadata: { decision: 'denied', reason, surface },
        })
        throw err
    }
}

/**
 * `preHandler` that guards every route in the plugin it is registered on.
 *
 * A request that names no brain passes straight through — project scoping still
 * applies, and this control is only about the extra dimension `brainId` opens.
 */
export function brainAccessGuard(surface: string) {
    return async function guard(req: FastifyRequest): Promise<void> {
        const brainId = requestedBrainId(req)
        if (isNil(brainId)) {
            return
        }
        const projectId = (req.params as { projectId?: string } | undefined)?.projectId
        const platformId = req.principal?.platform?.id
        if (isNil(projectId) || isNil(platformId)) {
            // No tenant on the request means nothing to check against. Fail
            // closed: an unauthenticated caller naming a brain is exactly the
            // case this exists for.
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'brainId requires an authenticated project context' },
            })
        }
        await checkBrainAccess(req.log, {
            brainId,
            platformId,
            projectId,
            actor: req.principal?.id ?? 'unknown',
            surface,
        })
    }
}
