import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PlatformUsageMetric,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { memoryClient } from '../../memory-client'
import { MemoryFeature } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'

/**
 * Phase 3j — alert rule CRUD.
 *
 * Thin proxy over memoryClient.* — all logic lives in the Rust
 * engine. TS owns the HTTP route shape + JSON-string serialization
 * over the gRPC contract (which keeps trigger/filter/notify/throttle
 * as opaque JSON strings to dodge proto-side schema churn).
 */
export const memoryAlertController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/', ListRoute, async (req) => {
        const platformId = req.principal.platform.id
        const result = await memoryClient.listAlertRules(
            { platformId, projectId: req.params.projectId },
            { platformId, projectId: req.params.projectId },
        )
        return result.rules.map(ruleToWire)
    })

    app.get('/:alertId', GetRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        try {
            const rule = await memoryClient.getAlertRule(
                {
                    alertRuleId: req.params.alertId,
                    platformId,
                    projectId: req.params.projectId,
                },
                { platformId, projectId: req.params.projectId },
            )
            return ruleToWire(rule)
        }
        catch (err) {
            if (err instanceof Error && err.message.toLowerCase().includes('not found')) {
                return reply.code(404).send({ message: 'alert rule not found' })
            }
            throw err
        }
    })

    app.post('/', CreateRoute, async (req) => {
        const platformId = req.principal.platform.id
        const userId = req.principal.type === PrincipalType.USER ? req.principal.id : undefined

        const quota = memoryQuotaService(req.log)
        const existing = await memoryClient.listAlertRules(
            { platformId, projectId: req.params.projectId },
            { platformId, projectId: req.params.projectId },
        )
        await quota.assertWithinLimit({
            platformId,
            feature: MemoryFeature.ACTIVE_TRIGGERS,
            metric: PlatformUsageMetric.MEMORY_ACTIVE_TRIGGERS,
            current: existing.rules.length,
        })

        const rule = await memoryClient.createAlertRule(
            {
                name: req.body.name,
                description: req.body.description,
                enabled: req.body.enabled,
                triggerJson: JSON.stringify(req.body.trigger),
                filterJson: req.body.filter ? JSON.stringify(req.body.filter) : undefined,
                notifyJson: JSON.stringify(req.body.notify),
                throttleJson: req.body.throttle ? JSON.stringify(req.body.throttle) : undefined,
                createdByUserId: userId,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return ruleToWire(rule)
    })

    app.patch('/:alertId', UpdateRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        try {
            const rule = await memoryClient.updateAlertRule(
                {
                    alertRuleId: req.params.alertId,
                    name: req.body.name,
                    description: req.body.description === null ? '' : req.body.description,
                    enabled: req.body.enabled,
                    triggerJson: req.body.trigger ? JSON.stringify(req.body.trigger) : undefined,
                    filterJson: req.body.filter === null ? '' : (req.body.filter ? JSON.stringify(req.body.filter) : undefined),
                    notifyJson: req.body.notify ? JSON.stringify(req.body.notify) : undefined,
                    throttleJson: req.body.throttle === null ? '' : (req.body.throttle ? JSON.stringify(req.body.throttle) : undefined),
                    platformId,
                    projectId: req.params.projectId,
                },
                { platformId, projectId: req.params.projectId },
            )
            return ruleToWire(rule)
        }
        catch (err) {
            if (err instanceof Error && err.message.toLowerCase().includes('not found')) {
                return reply.code(404).send({ message: 'alert rule not found' })
            }
            throw err
        }
    })

    app.delete('/:alertId', DeleteRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryClient.deleteAlertRule(
            {
                alertRuleId: req.params.alertId,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {}
    })

    app.get('/:alertId/fires', ListFiresRoute, async (req) => {
        const platformId = req.principal.platform.id
        const result = await memoryClient.listAlertFires(
            {
                alertRuleId: req.params.alertId,
                limit: 100,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return result.fires.map((f) => ({
            id: f.id,
            alertRuleId: f.alertRuleId,
            eventId: f.eventId ?? null,
            dedupeKey: f.dedupeKey,
            deliveryResults: safeParseJson(f.deliveryResultsJson),
            firedAt: f.firedAt,
        }))
    })
}

function ruleToWire(r: {
    id: string
    projectId: string
    name: string
    description?: string
    enabled: boolean
    triggerJson: string
    filterJson?: string
    notifyJson: string
    throttleJson?: string
    created: string
    updated: string
}): Record<string, unknown> {
    return {
        id: r.id,
        projectId: r.projectId,
        name: r.name,
        description: r.description ?? null,
        enabled: r.enabled,
        trigger: safeParseJson(r.triggerJson),
        filter: r.filterJson ? safeParseJson(r.filterJson) : null,
        notify: safeParseJson(r.notifyJson),
        throttle: r.throttleJson ? safeParseJson(r.throttleJson) : null,
        created: r.created,
        updated: r.updated,
    }
}

function safeParseJson(s: string): unknown {
    try { return JSON.parse(s) } catch { return null }
}

const ReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-alerts'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const WriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-alerts'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const TriggerSchema = Type.Object({
    kind: Type.String(),
    eventTypes: Type.Optional(Type.Array(Type.String())),
    from: Type.Optional(Type.String()),
    to: Type.Optional(Type.String()),
    patternKind: Type.Optional(Type.String()),
})

const FilterSchema = Type.Object({
    subjectKind: Type.Optional(Type.String()),
    subjectExternalIdPattern: Type.Optional(Type.String()),
    categories: Type.Optional(Type.Array(Type.String())),
    metadataMatch: Type.Optional(Type.Record(Type.String(), Type.Any())),
})

const NotifySchema = Type.Array(Type.Object({
    kind: Type.String(),
    url: Type.Optional(Type.String()),
    secret: Type.Optional(Type.String()),
    writeAs: Type.Optional(Type.Object({
        content: Type.String(),
        scope: Type.Optional(Type.Union([
            Type.Literal('project'),
            Type.Literal('platform'),
            Type.Literal('user'),
        ])),
    })),
}))

const ThrottleSchema = Type.Object({
    maxPerHour: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
    cooldownMinutes: Type.Optional(Type.Number({ minimum: 1, maximum: 10080 })),
    dedupOn: Type.Optional(Type.Union([
        Type.Literal('subject'),
        Type.Literal('subject+rule'),
        Type.Literal('rule'),
    ])),
})

const ListRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        description: 'List alert rules for this project.',
    },
}

const GetRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        description: 'Fetch one alert rule.',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
    },
}

const CreateRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Create an alert rule. Trigger.kind is one of: engine-event | segment-change | pattern-emerged.',
        body: Type.Object({
            name: Type.String({ minLength: 1, maxLength: 200 }),
            description: Type.Optional(Type.String({ maxLength: 1000 })),
            enabled: Type.Optional(Type.Boolean()),
            trigger: TriggerSchema,
            filter: Type.Optional(FilterSchema),
            notify: NotifySchema,
            throttle: Type.Optional(ThrottleSchema),
        }),
    },
}

const UpdateRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Patch an alert rule. Pass any subset of fields.',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
        body: Type.Object({
            name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
            description: Type.Optional(Type.Union([Type.String(), Type.Null()])),
            enabled: Type.Optional(Type.Boolean()),
            trigger: Type.Optional(TriggerSchema),
            filter: Type.Optional(Type.Union([FilterSchema, Type.Null()])),
            notify: Type.Optional(NotifySchema),
            throttle: Type.Optional(Type.Union([ThrottleSchema, Type.Null()])),
        }),
    },
}

const DeleteRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Delete an alert rule + its fire history.',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
    },
}

const ListFiresRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        description: 'List recent fires for an alert rule (last 100).',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
    },
}
