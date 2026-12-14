import { securityAccess } from '@activepieces/server-shared'
import {
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UserPrincipal,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { assertSyncEntitled } from './memory-sync-entitlement'
import { memorySyncService } from './memory-sync-service'

/**
 * Memory sync bind — platform-scoped (no projectId in URL).
 *
 * Engine calls this when its push touches a memory whose projectId
 * isn't bound locally AND `binding_policy = "auto_create"`. The SaaS
 * creates a new project owned by the authenticated user and returns
 * its `(platformId, projectId)`; the engine writes that to its
 * `project_bindings` table and re-tries the push.
 *
 * Mounted at `/v1/memory/sync` (see memory-routes-module.ts). Separate
 * controller from push/pull because the URL prefix is different —
 * `/v1/memory/sync` here vs `/v1/projects/:projectId/memory/sync` for
 * push and pull. Fastify can't share both prefixes from one
 * registration.
 *
 * Idempotent: a second bind with the same (platformId, ownerId,
 * displayName) returns the same project with `created: false`. The
 * engine moves cwds around (or rebinds after a reinstall) so we don't
 * want each call to mint a new project.
 */
export const memorySyncBindController: FastifyPluginAsyncTypebox = async (app) => {
    // Gated on `memory.sync`, same as push.
    //
    // Bind exists only to serve a push — the engine calls it when a push
    // touches a project the SaaS doesn't know yet — so leaving it open
    // would let an unentitled client mint projects on our infrastructure
    // for pushes that are going to be refused anyway. It is also a WRITE
    // that creates a durable row, which is the side of the line push is on.
    //
    // Non-destructive by construction: the engine treats a bind failure as
    // "skip this project this cycle" and `continue`s, so the affected rows
    // keep `sync_status='pending'` and no other project's sync is affected.
    // That path already existed for the platform-admin 403 an ordinary team
    // member gets, so a 402 needs nothing new from the engine.
    app.post('/bind', BindRoute, async (req) => {
        const principal = req.principal as UserPrincipal
        await assertSyncEntitled(req.log, principal.platform.id)
        return memorySyncService(req.log).bindCwdToNewProject({
            platformId: principal.platform.id,
            ownerId: principal.id,
            displayName: req.body.displayName,
            cwd: req.body.cwd,
        })
    })
}

const BindRoute = {
    config: {
        // Engine-initiated; the authenticated user owns the new project.
        // Same auth shape as license/codes (self-serve mint for the
        // authenticated user).
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
        ]),
    },
    schema: {
        tags: ['memory-sync'],
        description: 'Create (or look up) a SaaS project for a desktop-engine binding. Engine calls this when it pushes a memory whose projectId is not yet known to the SaaS and `binding_policy = "auto_create"` is set.',
        body: Type.Object({
            displayName: Type.String({ minLength: 1, maxLength: 200 }),
            cwd: Type.String({ minLength: 1, maxLength: 500 }),
        }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}
