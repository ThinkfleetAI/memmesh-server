import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { memoryClient } from '../../memory-client'

/**
 * Phase 3i — memory event read surface.
 *
 * Thin proxy over memoryClient.pollEvents (Rust gRPC). The TS layer
 * owns the HTTP shape; the Rust engine owns the event log.
 */
export const memoryEventController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/', PollEventsRoute, async (req) => {
        const platformId = req.principal.platform.id
        const result = await memoryClient.pollEvents(
            {
                sinceIso: req.query.since,
                limit: req.query.limit,
                eventTypes: req.query.eventTypes
                    ? req.query.eventTypes.split(',').map((s) => s.trim()).filter(Boolean)
                    : [],
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return result.events.map((e) => ({
            id: e.id,
            eventType: e.eventType,
            subject: e.subject ? { kind: e.subject.kind, externalId: e.subject.externalId } : null,
            severity: e.severity,
            payload: e.payloadJson ? safeParseJson(e.payloadJson) : {},
            sourceMemoryIds: e.sourceMemoryIds,
            sourcePatternId: e.sourcePatternId ?? null,
            emittedByPack: e.emittedByPack ?? null,
            occurredAt: e.occurredAt,
        }))
    })
}

function safeParseJson(s: string): unknown {
    try { return JSON.parse(s) } catch { return {} }
}

const EventReadSecurity = {
    config: {
        security: securityAccess.project(
            // ENGINE = first-party flow pieces (MemMesh On-Memory-Event) polling
            // memory events as themselves via the engine token; project + platform
            // are baked into the token, so a flow only reads its own project.
            [PrincipalType.USER, PrincipalType.SERVICE, PrincipalType.ENGINE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-events'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const PollEventsRoute = {
    ...EventReadSecurity,
    schema: {
        ...EventReadSecurity.schema,
        description: 'Poll the memory event log. Returns events newer than `since` (ISO timestamp), optionally filtered by eventTypes (comma-separated). Use the last returned event\'s occurredAt as the next `since` value.',
        querystring: Type.Object({
            since: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
            eventTypes: Type.Optional(Type.String()),
        }),
    },
}
