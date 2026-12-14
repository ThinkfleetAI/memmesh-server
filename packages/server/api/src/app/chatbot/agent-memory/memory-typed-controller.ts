import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PlatformUsageMetric,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import dayjs from 'dayjs'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { memoryClient } from '../../memory-client'
import { MemoryFeature, MemoryMeter } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'

/**
 * Typed-attribute HTTP surface — the structured/numeric data the engine can
 * reason over (range queries, thresholds, trajectories) instead of opaque
 * metadata JSON.
 *
 * Thin proxy over the Rust engine's typed-attribute RPCs. Two ingest paths:
 *  - POST /observations         — synchronous; returns the IngestReport now.
 *  - POST /observations/enqueue — queues a MEMORY_TYPED_OBSERVATION_INGEST
 *                                 BullMQ job; returns 202 + { enqueued }. The
 *                                 scalable path for high-volume callers.
 */
export const memoryTypedController: FastifyPluginAsyncTypebox = async (app) => {
    // ── Attribute registry ───────────────────────────────────────────
    app.post('/attributes', UpsertAttributeRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const b = req.body
        const def = await memoryClient.upsertAttributeDef(
            {
                id: '',
                platformId,
                projectId,
                attributeKey: b.attributeKey,
                dataType: b.dataType,
                unit: b.unit,
                minValid: b.minValid,
                maxValid: b.maxValid,
                required: b.required ?? false,
                metadataJson: b.metadata ? JSON.stringify(b.metadata) : undefined,
            },
            { platformId, projectId },
        )
        return def
    })

    app.get('/attributes', ListAttributesRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const result = await memoryClient.queryAttributeDefs(
            { platformId, projectId, attributeKey: req.query.attributeKey, limit: req.query.limit, offset: req.query.offset },
            { platformId, projectId },
        )
        return result.defs
    })

    // ── Observations ─────────────────────────────────────────────────
    app.post('/observations', IngestRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const quota = memoryQuotaService(req.log)
        const observationCount = req.body.observations.length
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.EVENTS_INGESTED,
            meter: MemoryMeter.EVENTS_INGESTED,
            metric: PlatformUsageMetric.MEMORY_EVENTS_INGESTED,
            delta: observationCount,
        })
        const report = await memoryClient.saveTypedObservations(
            {
                platformId,
                projectId,
                observations: req.body.observations.map((o) => ({
                    id: o.id ?? '',
                    platformId,
                    projectId,
                    attributeKey: o.attributeKey,
                    subjectKind: o.subjectKind,
                    subjectExternalId: o.subjectExternalId,
                    valueNumeric: o.valueNumeric,
                    valueText: o.valueText,
                    valueBool: o.valueBool,
                    valueTs: o.valueTs,
                    observedAt: o.observedAt,
                    source: o.source,
                    trust: o.trust,
                    qualityScore: undefined,
                    status: undefined,
                })),
            },
            { platformId, projectId },
        )
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.EVENTS_INGESTED,
            amount: observationCount,
            properties: { project_id: projectId },
        })
        return report
    })

    app.post('/observations/enqueue', EnqueueRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_TYPED_OBSERVATION_INGEST,
                data: { platformId, projectId, observations: req.body.observations },
            },
            schedule: { type: 'one-time', date: dayjs() },
        })
        return reply.status(202).send({ enqueued: req.body.observations.length })
    })

    app.get('/observations', QueryObservationsRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const q = req.query
        const result = await memoryClient.queryTypedObservations(
            {
                platformId,
                projectId,
                subjectKind: q.subjectKind,
                subjectExternalId: q.subjectExternalId,
                attributeKey: q.attributeKey,
                since: q.since,
                until: q.until,
                minValue: q.minValue,
                maxValue: q.maxValue,
                status: q.status,
                limit: q.limit,
                offset: q.offset,
            },
            { platformId, projectId },
        )
        return result.observations
    })

    // ── Accumulator (running stats for a subject + attribute) ─────────
    app.get('/accumulator', AccumulatorRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const q = req.query
        const acc = await memoryClient.getAccumulator(
            {
                platformId,
                subjectKind: q.subjectKind,
                subjectExternalId: q.subjectExternalId,
                attributeKey: q.attributeKey,
            },
            { platformId, projectId },
        )
        return acc
    })
}

// ── Security + schemas ───────────────────────────────────────────────

const writeSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
}
const readSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
}

const params = Type.Object({ projectId: ApId })
const tags = ['memory-typed']
const ObservationInput = Type.Object({
    id: Type.Optional(Type.String()),
    attributeKey: Type.String(),
    subjectKind: Type.String(),
    subjectExternalId: Type.String(),
    valueNumeric: Type.Optional(Type.Number()),
    valueText: Type.Optional(Type.String()),
    valueBool: Type.Optional(Type.Boolean()),
    valueTs: Type.Optional(Type.String()),
    observedAt: Type.String(),
    source: Type.Optional(Type.String()),
    trust: Type.Optional(Type.Number()),
})

const UpsertAttributeRoute = {
    ...writeSecurity,
    schema: {
        tags,
        description: 'Register or update a typed-attribute definition (type + plausibility range). Drives input validation on ingest.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({
            attributeKey: Type.String(),
            dataType: Type.Union([
                Type.Literal('numeric'),
                Type.Literal('categorical'),
                Type.Literal('temporal'),
                Type.Literal('boolean'),
            ]),
            unit: Type.Optional(Type.String()),
            minValid: Type.Optional(Type.Number()),
            maxValid: Type.Optional(Type.Number()),
            required: Type.Optional(Type.Boolean()),
            metadata: Type.Optional(Type.Unknown()),
        }),
    },
}

const ListAttributesRoute = {
    ...readSecurity,
    schema: {
        tags,
        description: 'List registered typed-attribute definitions for the project.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: Type.Object({
            attributeKey: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
            offset: Type.Optional(Type.Number({ minimum: 0 })),
        }),
    },
}

const IngestRoute = {
    ...writeSecurity,
    schema: {
        tags,
        description: 'Ingest a batch of typed observations synchronously. Each row is validated against its attribute definition (accepted or quarantined) and accepted numeric values are folded into per-subject accumulators. Returns the IngestReport.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({ observations: Type.Array(ObservationInput, { minItems: 1, maxItems: 10000 }) }),
    },
}

const EnqueueRoute = {
    ...writeSecurity,
    schema: {
        tags,
        description: 'Queue a batch of typed observations for asynchronous ingest (the scalable path). Returns 202 with the count enqueued.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({ observations: Type.Array(ObservationInput, { minItems: 1, maxItems: 50000 }) }),
    },
}

const QueryObservationsRoute = {
    ...readSecurity,
    schema: {
        tags,
        description: 'Query raw typed observations by subject, attribute, time window, and numeric value range.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: Type.Object({
            subjectKind: Type.Optional(Type.String()),
            subjectExternalId: Type.Optional(Type.String()),
            attributeKey: Type.Optional(Type.String()),
            since: Type.Optional(Type.String()),
            until: Type.Optional(Type.String()),
            minValue: Type.Optional(Type.Number()),
            maxValue: Type.Optional(Type.Number()),
            status: Type.Optional(Type.Union([Type.Literal('accepted'), Type.Literal('quarantined')])),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 5000 })),
            offset: Type.Optional(Type.Number({ minimum: 0 })),
        }),
    },
}

const AccumulatorRoute = {
    ...readSecurity,
    schema: {
        tags,
        description: 'Read the running statistics (count, mean, variance, min/max, last, cumulative, EWMA) for a subject + attribute.',
        params,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: Type.Object({
            subjectKind: Type.String(),
            subjectExternalId: Type.String(),
            attributeKey: Type.String(),
        }),
    },
}
