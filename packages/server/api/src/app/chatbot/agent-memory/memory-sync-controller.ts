import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { assertSyncEntitled } from './memory-sync-entitlement'
import { memorySyncService, SyncMemoryItem } from './memory-sync-service'

/**
 * Memory sync HTTP surface — push + pull.
 *
 * Mounted at `/v1/projects/:projectId/memory/sync` (see
 * memory-routes-module.ts). Consumed by the Rust engine's
 * `crates/sync/src/lib.rs::SyncClient`. The wire format is defined
 * there; we mirror it exactly.
 *
 * Auth: standard project-scoped user-or-service principal. The engine
 * presents a Bearer JWT; the controller checks the JWT carries access
 * to the URL's `projectId`. Cross-tenant pushes are rejected at the
 * service layer (per-row platform/project mismatch check).
 *
 * Entitlement: `memory.sync` is asserted on PUSH and not on PULL. That
 * asymmetry is the point, not an oversight — see the note on each
 * handler.
 *
 * The bind endpoint lives in a separate controller because it's
 * platform-scoped, not project-scoped — you can't have `projectId` in
 * the URL when the whole point of the call is to create a project.
 */
export const memorySyncController: FastifyPluginAsyncTypebox = async (app) => {
    // POST /push — engine batches up to N pending rows and sends them.
    //
    // Gated on `memory.sync`. Push is where sync costs us something and
    // where the value sits: it is what makes a second machine, and a
    // second person, see the first one's memories.
    //
    // The gate runs BEFORE the batch is examined, and that ordering is the
    // whole safety argument. A refusal produces no per-item outcomes, so
    // the engine cannot mark anything `conflict`; the rows stay `pending`
    // on the device, indefinitely, and go out on the first cycle after the
    // plan comes back. See memory-sync-entitlement.ts.
    app.post('/push', PushRoute, async (req) => {
        const platformId = req.principal.platform.id
        await assertSyncEntitled(req.log, platformId)
        return memorySyncService(req.log).upsertItems({
            platformId,
            projectId: req.projectId,
            deviceId: req.body.deviceId,
            items: req.body.items as SyncMemoryItem[],
        })
    })

    // GET /pull — engine walks `updated` ascending from its cursor.
    //
    // Deliberately NOT gated. Pull returns the caller's own memories to the
    // caller, and with push gated it cannot return anything the caller did
    // not already put here — so refusing it earns no revenue and protects
    // no margin. What it would do is strand a lapsed customer's corpus on a
    // server they can no longer read: the only other bulk-read route out of
    // here, POST /memory/exports, is gated on `memory.compliance`, which is
    // a HIGHER tier than sync. Gating pull too would mean the cheapest way
    // to get your own data back is to buy a more expensive plan than the one
    // that lapsed. That is a lock-in, not a paywall, and under GDPR
    // portability it is one we would have to answer for.
    //
    // If pull's serving cost ever becomes the problem, the lever is a
    // metered allowance (as the Mesh Router does), not an access gate.
    app.get('/pull', PullRoute, async (req) => {
        return memorySyncService(req.log).pullSince({
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            since: req.query.since ?? null,
            limit: req.query.limit ?? 100,
        })
    })
}

// ─── Route schemas ──────────────────────────────────────────────────

const SyncReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-sync'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const SyncWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-sync'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

// The engine's wire format is opaque to TypeBox — we accept Any() for
// the items array and let the service validate row-by-row. This keeps
// schema drift between engine and SaaS from blocking the whole batch.
const PushRoute = {
    ...SyncWriteSecurity,
    schema: {
        ...SyncWriteSecurity.schema,
        description: 'Push a batch of memory items from a desktop engine. Items are upserted (last-write-wins by `updated`); per-row rejections are returned in the response.',
        body: Type.Object({
            deviceId: Type.String(),
            items: Type.Array(Type.Any()),
        }),
    },
}

const PullRoute = {
    ...SyncReadSecurity,
    schema: {
        ...SyncReadSecurity.schema,
        description: 'Pull memory items updated since the given cursor. Returns up to `limit` rows ordered ascending by `updated`, plus a fresh cursor and a `hasMore` flag.',
        querystring: Type.Object({
            since: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
        }),
    },
}
