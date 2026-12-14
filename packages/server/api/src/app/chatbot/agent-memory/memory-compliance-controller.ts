import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { memoryClient } from '../../memory-client'
import { MemoryFeature } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'

/**
 * Phase 3f — GDPR-grade compliance surface.
 *
 *   POST /export        Art. 15: returns every memory + pattern +
 *                       observation + event + alert fire for a subject
 *   POST /hard-delete   Art. 17: cascades delete across the same set
 *                       and writes a tombstone audit row
 *
 * Thin proxies over Rust gRPC.
 *
 * Entitlement: the DSR actions (export, audit log, hard-delete) are gated on
 * `memory.compliance` (Growth tier and up). `assertEntitled` throws
 * FEATURE_DISABLED with an upgrade prompt when the plan lacks it.
 */
export const memoryComplianceController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/export', ExportRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.COMPLIANCE)
        const result = await memoryClient.exportSubject(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        // Parse the JSON bundle once at the edge so callers get
        // structured JSON, not a string-encoded blob.
        return {
            subject: result.subject
                ? { kind: result.subject.kind, externalId: result.subject.externalId }
                : req.body.subject,
            export: safeParseJson(result.exportJson),
            counts: {
                memories: result.memoryCount,
                patterns: result.patternCount,
                observations: result.observationCount,
                events: result.eventCount,
                alertFires: result.alertFireCount,
            },
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    app.get('/audit', ListAuditRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.COMPLIANCE)
        const subject = req.query.subjectKind && req.query.subjectExternalId
            ? { kind: req.query.subjectKind, externalId: req.query.subjectExternalId }
            : undefined
        const result = await memoryClient.listAuditEvents(
            {
                subject,
                actor: req.query.actor,
                eventTypes: req.query.eventTypes
                    ? req.query.eventTypes.split(',').map((s) => s.trim()).filter(Boolean)
                    : [],
                sinceIso: req.query.since,
                limit: req.query.limit,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return result.events.map((e) => ({
            id: e.id,
            created: e.created,
            actor: e.actor,
            eventType: e.eventType,
            query: e.query ?? null,
            memoryIds: e.memoryIds ?? null,
            resultCount: e.resultCount,
            metadata: e.metadataJson ? safeParseJson(e.metadataJson) : {},
        }))
    })

    app.get('/packs', ListPacksRoute, async (req) => {
        const platformId = req.principal.platform.id
        const result = await memoryClient.listPacks(
            { platformId, projectId: req.params.projectId },
            { platformId, projectId: req.params.projectId },
        )
        return result.packs.map((p) => ({
            id: p.id,
            version: p.version,
            description: p.description,
            ownsClasses: p.ownsClasses,
            regulatoryTags: p.regulatoryTags,
        }))
    })

    app.post('/hard-delete', HardDeleteRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.COMPLIANCE)
        const result = await memoryClient.hardDeleteSubject(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                reason: req.body.reason,
                dryRun: req.body.dryRun ?? false,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            subject: result.subject
                ? { kind: result.subject.kind, externalId: result.subject.externalId }
                : req.body.subject,
            memoriesDeleted: result.memoriesDeleted,
            patternsDeleted: result.patternsDeleted,
            observationsDeleted: result.observationsDeleted,
            eventsDeleted: result.eventsDeleted,
            alertFiresDeleted: result.alertFiresDeleted,
            dryRun: result.dryRun,
            auditEventId: result.auditEventId ?? null,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })
}

function safeParseJson(s: string): unknown {
    try { return JSON.parse(s) } catch { return null }
}

const SubjectSchema = Type.Object({
    kind: Type.String(),
    externalId: Type.String(),
})

const ExportRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            // Export is read-tier but high-sensitivity — gated on
            // WRITE_MEMORY because most ops who can export should also
            // be able to delete (Art. 15 and Art. 17 land on the same
            // person typically).
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'GDPR Art. 15 subject-access export. Returns every memory, pattern, observation, event, and alert fire that references the named subject.',
        body: Type.Object({ subject: SubjectSchema }),
    },
}

const ListAuditRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List memory audit events. GDPR Art. 15 "who accessed my data" — pass subjectKind + subjectExternalId to narrow to one subject\'s access log.',
        querystring: Type.Object({
            subjectKind: Type.Optional(Type.String()),
            subjectExternalId: Type.Optional(Type.String()),
            actor: Type.Optional(Type.String()),
            eventTypes: Type.Optional(Type.String()),
            since: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
        }),
    },
}

const ListPacksRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List installed compliance packs (HIPAA, GDPR, etc.) — manifests only, surfaced for tenant transparency about what redaction / consent rules are active.',
    },
}

const HardDeleteRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'GDPR Art. 17 right-to-erasure. Cascade-deletes memories + patterns + observations + events + alert fires for a subject. Writes a single tombstone audit row.',
        body: Type.Object({
            subject: SubjectSchema,
            reason: Type.String({ minLength: 1, maxLength: 1000 }),
            dryRun: Type.Optional(Type.Boolean()),
        }),
    },
}
