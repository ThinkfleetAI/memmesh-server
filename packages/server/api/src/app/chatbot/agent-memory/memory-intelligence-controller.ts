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
import { memorySettingsService } from '../../memory-settings/memory-settings.service'
import { MemoryFeature, MemoryMeter } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'
import { calibrationTrend } from './calibration-trend-service'
import { brainAccessGuard } from './brain-access'

// A DERIVED target: the label is COMPUTED from the observation stream rather
// than read from it, which is what makes churn, reactivation and threshold
// targets expressible at all. Without it a target can only name something
// already recorded — so predicting churn would require the customer to emit a
// `churn` event, meaning they had already computed the answer.
//
// Carried as a JSON string because the engine's AST is recursive (`then` nests
// definitions). Validated engine-side, which is the only place that knows the
// grammar; duplicating the rules here would give two answers to "is this
// definition valid" and eventually two different ones. We bound the SIZE, since
// that is the part a schema can honestly enforce.
//
// Example: {"op":"absent","event":"purchase","window_days":90}
const DefinitionSchema = Type.Optional(Type.String({ minLength: 2, maxLength: 4000 }))

/**
 * The Prediction + Behavior surfaces, exposed over HTTP.
 *
 * The engine already implements these as gRPC RPCs (Predict, GetProfile);
 * this controller is the thin REST proxy so flobyte pieces — and any HTTP
 * caller — can consume them without speaking gRPC.
 *
 *   POST /predict   forward-looking predictions for a subject
 *   POST /profile   the subject's behavioral profile (preferences,
 *                   cadence, risk indicators)
 *   POST /discover  emergent behaviors across the project (clusters of
 *                   like-behaving subjects, with prevalence + stability)
 *
 * Plus the prediction TARGET REGISTRY — the durable, named form of a declared
 * target, so a target can be referenced, scheduled, and scored over time
 * instead of existing only for the duration of one call:
 *
 *   POST   /targets        define (upsert on name)
 *   GET    /targets        list the project's targets
 *   GET    /targets/:name  resolve one
 *   DELETE /targets/:name  retire a definition (never touches the ledger)
 *
 * The prediction/profile/discover routes are read-tier (Permission.READ_MEMORY);
 * defining and deleting a target are WRITE_MEMORY, since a target definition is
 * configuration that changes what gets predicted and scored. See
 * prediction-api-v2 spec for where this is headed (general any-target
 * prediction + calibrated confidence + abstention).
 */
export const memoryIntelligenceController: FastifyPluginAsyncTypebox = async (app) => {
    // Guards every route below, including ones added later. `brainId` arrives
    // from the caller here (unlike MCP, where it is closed over), so it is an
    // authorization input and has to be checked before it reaches a filter.
    app.addHook('preHandler', brainAccessGuard('memory-intelligence'))

    app.post('/predict', PredictRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        // Predictions are the value-meter (memory.predictions). The parallel
        // lattice /predict already gates+meters; this REST proxy — which the
        // predictions UI actually calls — must do the same or predictions leak
        // unmetered. Same feature/meter/metric as lattice-controller.
        const quota = memoryQuotaService(req.log)
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.PREDICTIONS,
            meter: MemoryMeter.PREDICTIONS,
            metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
        })
        // Fill omitted knobs from the project's saved fine-tuning defaults; an
        // explicit per-request value always wins.
        const settings = await memorySettingsService.get(projectId)
        const result = await memoryClient.predict(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                horizonDays: req.body.horizonDays ?? settings.predict?.horizonDays,
                limit: req.body.limit ?? settings.predict?.limit,
                minConfidence: req.body.minConfidence ?? settings.predict?.minConfidence,
                // Declarative target (v2 general prediction). When present, the
                // engine predicts this target from the subject's history and
                // returns a `targetPrediction` instead of pattern projections.
                // eventType defaults to '' (the generated type requires it);
                // numeric/anomaly targets use attributeKey instead.
                target: req.body.target
                    ? {
                        kind: req.body.target.kind,
                        eventType: req.body.target.eventType ?? '',
                        attributeKey: req.body.target.attributeKey,
                        lookbackDays: req.body.target.lookbackDays,
                        // Derived target. The engine rejects this alongside an
                        // eventType/attributeKey rather than picking one, so we
                        // forward exactly what the caller sent.
                        definition: req.body.target.definition,
                    }
                    : undefined,
                // Reference a REGISTERED target instead of inlining the spec.
                // The engine rejects both being set rather than silently
                // picking one, so we forward exactly what the caller sent.
                targetName: req.body.targetName,
                // Read-only proxy: never fire prediction.imminent events as a
                // side effect of a query. Use the events/alerts surface for that.
                emitEvents: false,
                platformId,
                projectId,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.PREDICTIONS,
            properties: { project_id: projectId },
        })
        return result
    })

    app.post('/profile', ProfileRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.getProfile(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                platformId,
                projectId,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    // Track record: is our calibration improving as outcomes resolve? Reads the
    // durable ledger directly (no engine round-trip) — it's a SaaS-Postgres
    // aggregation. Read-tier, unmetered (a dashboard read, not a prediction).
    app.get('/calibration-trend', CalibrationTrendRoute, async (req) => {
        const projectId = req.params.projectId
        return calibrationTrend(projectId, {
            brainId: req.query.brainId,
            windowDays: req.query.windowDays,
            lookbackDays: req.query.lookbackDays,
        })
    })

    // ─── Prediction target registry ─────────────────────────────────
    //
    // A target defined here is the thing /predict references by `targetName`,
    // and the thing calibration is measured against over time.

    app.post('/targets', DefineTargetRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.defineTarget(
            {
                platformId,
                projectId,
                brainId: req.body.brainId,
                name: req.body.name,
                kind: req.body.kind,
                eventType: req.body.eventType,
                attributeKey: req.body.attributeKey,
                definition: req.body.definition,
                lookbackDays: req.body.lookbackDays,
                horizonDays: req.body.horizonDays,
                maxIntervalWidth: req.body.maxIntervalWidth,
                description: req.body.description,
                enabled: req.body.enabled,
                createdByUserId: req.principal.type === PrincipalType.USER ? req.principal.id : undefined,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    app.get('/targets', ListTargetsRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.listTargets(
            {
                platformId,
                projectId,
                brainId: req.query.brainId,
                includeDisabled: req.query.includeDisabled ?? false,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    app.get('/targets/:name', GetTargetRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.getTarget(
            { platformId, projectId, name: req.params.name },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    app.delete('/targets/:name', DeleteTargetRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.deleteTarget(
            { platformId, projectId, name: req.params.name },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    // ─── Prediction operations ──────────────────────────────────────
    //
    // Both of these existed only as engine gRPC until now, which meant nobody
    // outside the cluster could run them — the calibration page could display
    // an ECE it had no way to help anyone produce.

    // POST /backtest — replay the predictor over a subject's own history.
    //
    // With persist=true this is the CALIBRATION BOOTSTRAP: conformal needs 19
    // resolved predictions before it can state a coverage guarantee, and a live
    // prediction yields one per horizon — eighteen months at a 30-day horizon.
    // Replaying existing history produces the same evidence now. Metered as a
    // prediction: it runs the estimator once per cut point.
    app.post('/backtest', BacktestRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const quota = memoryQuotaService(req.log)
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.PREDICTIONS,
            meter: MemoryMeter.PREDICTIONS,
            metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
        })
        const result = await memoryClient.backtest(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                eventType: req.body.eventType ?? '',
                // Backtest a derived target. The engine replays over the
                // definition's rising edges and drops cut points where it was
                // ALREADY true — so a churn backtest scores only subjects who
                // had not yet churned at the cut point.
                definition: req.body.definition,
                lookbackDays: req.body.lookbackDays,
                horizonDays: req.body.horizonDays,
                cutPoints: req.body.cutPoints,
                bins: req.body.bins,
                // Default false: a dry run tells an operator what they'd get
                // before it writes anything into the calibration set.
                persist: req.body.persist ?? false,
                brainId: req.body.brainId,
                platformId,
                projectId,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.PREDICTIONS,
            properties: { project_id: projectId },
        })
        return result
    })

    // POST /what-if — counterfactual: re-run the SAME estimator over a history
    // with hypothesized events spliced in, and diff the arms.
    //
    // The response's `verdict` carries an explicit associational-not-causal
    // caveat. Do NOT strip it when surfacing this: a base-rate estimator will
    // happily report that hypothesizing three more purchases raises
    // P(purchase), which is arithmetic rather than evidence that causing them
    // would help.
    app.post('/what-if', WhatIfRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        const quota = memoryQuotaService(req.log)
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.PREDICTIONS,
            meter: MemoryMeter.PREDICTIONS,
            metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
        })
        const result = await memoryClient.whatIf(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                targetEventType: req.body.targetEventType,
                interventionEventType: req.body.interventionEventType,
                interventionDaysAgo: req.body.interventionDaysAgo,
                horizonDays: req.body.horizonDays,
                lookbackDays: req.body.lookbackDays,
                brainId: req.body.brainId,
                platformId,
                projectId,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.PREDICTIONS,
            properties: { project_id: projectId },
        })
        return result
    })

    // POST /procedures/match — which recorded procedure applies to a task.
    //
    // Reachable only through MCP until now, so the console had no way to test
    // whether a confirmed procedure actually fires for the tasks it was written
    // for. Returns an EMPTY list when nothing applies — the normal case, not an
    // error.
    app.post('/procedures/match', MatchProceduresRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.matchProcedures(
            {
                task: req.body.task,
                minScore: req.body.minScore,
                maxMatches: req.body.maxMatches,
                brainId: req.body.brainId,
                platformId,
                projectId,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })

    app.post('/discover', DiscoverRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.discoverBehaviors(
            {
                platformId,
                projectId,
                simThreshold: req.body.simThreshold,
                minClusterSize: req.body.minClusterSize,
                minStability: req.body.minStability,
                maxMembers: req.body.maxMembers,
                // Read-only discovery on this route. The engine has always had
                // this field; the stale generated client just never sent it.
                promote: false,
            },
            { platformId, projectId, impersonator: req.principal.type === PrincipalType.USER ? req.principal.impersonatedBy : undefined },
        )
    })
}

const SubjectSchema = Type.Object({
    kind: Type.String(),
    externalId: Type.String(),
})

const PredictRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Predictions for a subject. Default: forward-looking projections of mined behavior patterns within a horizon, each with a calibrated confidence interval. Supply `target` to predict a declared outcome (e.g. P(reorder within 30d)) from the subject\'s history instead — returns `targetPrediction`, with first-class abstention when there is not enough signal.',
        body: Type.Object({
            subject: SubjectSchema,
            horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
            minConfidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            // Declarative target (v2). kind: event_occurrence | numeric | event_time | anomaly.
            // event_type: the event to predict (event_occurrence/event_time).
            // attributeKey: the typed attribute to predict/monitor (numeric/anomaly).
            target: Type.Optional(Type.Object({
                kind: Type.String(),
                eventType: Type.Optional(Type.String()),
                attributeKey: Type.Optional(Type.String()),
                lookbackDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
                definition: DefinitionSchema,
            })),
            // Reference a registered target by name (POST /targets) instead of
            // inlining `target`. Setting both is rejected by the engine.
            targetName: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
        }),
    },
}

const CalibrationTrendRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Calibration TREND over time — expected calibration error (ECE) and Brier score per time window, computed from the durable prediction ledger (resolved prediction → realized outcome pairs). The proof the flywheel is working: watch ECE fall as the engine re-fits on its own resolved outcomes. Optionally scope to one brain.',
        querystring: Type.Object({
            brainId: Type.Optional(ApId),
            windowDays: Type.Optional(Type.Number({ minimum: 1, maximum: 90 })),
            lookbackDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
        }),
    },
}

const ProfileRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'The subject\'s behavioral profile — learned preferences, cadence, channel/time affinity, and active risk indicators.',
        body: Type.Object({
            subject: SubjectSchema,
        }),
    },
}

const BacktestRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            // persist=true writes to the prediction ledger, which is what
            // calibration is computed from — a write, not a query.
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Replay the predictor over a subject\'s own history and score it — calibration as a number today, without waiting for live horizons. Leak-free: at each past cut point the estimator sees only what was known then. Returns ECE, Brier, coverage, and how often it abstained. With `persist: true` the resolved pairs are written to the prediction ledger, which is what lets conformal state a coverage guarantee — live predictions produce only one calibration sample per horizon. Cut points are spaced at least one horizon apart so their resolution windows do not overlap; a history too short to fit two independent points is refused with a reason rather than scored from one sample.',
        body: Type.Object({
            subject: SubjectSchema,
            eventType: Type.Optional(Type.String()),
            definition: DefinitionSchema,
            lookbackDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
            horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            cutPoints: Type.Optional(Type.Number({ minimum: 2, maximum: 500 })),
            bins: Type.Optional(Type.Number({ minimum: 2, maximum: 50 })),
            persist: Type.Optional(Type.Boolean()),
            brainId: Type.Optional(ApId),
        }),
    },
}

const WhatIfRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Counterfactual prediction — "what would change if X happened?". Splices hypothesized events into the subject\'s history and re-runs the SAME estimator, so any difference is attributable to the intervention rather than to a modelling choice. Nothing is persisted. ASSOCIATIONAL, NOT CAUSAL: it reports how the estimate responds to added data, not evidence that causing it would produce the change — the caveat is carried in `verdict` and must not be stripped when displaying it. Returns `usable: false` when either arm abstained (there is then nothing to compare), and `distinguishable: false` when the two intervals overlap, meaning the move is within the noise of the estimates and must not be reported as an expected change.',
        body: Type.Object({
            subject: SubjectSchema,
            targetEventType: Type.String(),
            interventionEventType: Type.String({ minLength: 1 }),
            interventionDaysAgo: Type.Array(Type.Number({ minimum: 0 }), { minItems: 1, maxItems: 100 }),
            horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            lookbackDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
            brainId: Type.Optional(ApId),
        }),
    },
}

const MatchProceduresRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Which recorded procedure applies to a task, matched on the procedure\'s declared `whenToUse` trigger rather than by embedding similarity. Returns an EMPTY list when nothing applies — the normal case, and a complete answer meaning "no established method", not a lookup failure. Only CONFIRMED procedures are matchable, so induced candidates stay invisible until a steward confirms them. `candidatesConsidered` distinguishes "this project has no matchable procedures at all" from "none applied here".',
        body: Type.Object({
            task: Type.String({ minLength: 1 }),
            minScore: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            maxMatches: Type.Optional(Type.Number({ minimum: 1, maximum: 20 })),
            brainId: Type.Optional(ApId),
        }),
    },
}

const DiscoverRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Discover emergent behaviors across the project — clusters of subjects that behave alike, each with prevalence, stability (cohesion), member subjects, and explainable evidence. Behaviors are not a fixed menu: the engine finds them from the data and abstains structurally, dropping weak or loose clusters as noise rather than returning them.',
        body: Type.Object({
            simThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            minClusterSize: Type.Optional(Type.Number({ minimum: 2, maximum: 1000 })),
            minStability: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            maxMembers: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
        }),
    },
}

const TargetNameParams = Type.Object({ projectId: ApId, name: Type.String({ minLength: 1, maxLength: 128 }) })

const DefineTargetRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            // A target definition is configuration that changes what gets
            // predicted and scored — a write, not a query.
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Define a prediction target — the durable, named form of a declared target, which /predict then references by `targetName`. Upserts on `name`, so replaying a definition converges instead of failing. `maxIntervalWidth` declares the width above which an estimate is not actionable for this target\'s purpose, so the engine abstains rather than returning a useless interval.',
        body: Type.Object({
            name: Type.String({ minLength: 1, maxLength: 128 }),
            kind: Type.Union([
                Type.Literal('event_occurrence'),
                Type.Literal('event_time'),
                Type.Literal('numeric'),
                Type.Literal('anomaly'),
            ]),
            eventType: Type.Optional(Type.String({ maxLength: 128 })),
            attributeKey: Type.Optional(Type.String({ maxLength: 128 })),
            definition: DefinitionSchema,
            lookbackDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
            horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            maxIntervalWidth: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
            description: Type.Optional(Type.String()),
            enabled: Type.Optional(Type.Boolean()),
            brainId: Type.Optional(ApId),
        }),
    },
}

const ListTargetsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List the project\'s registered prediction targets. Disabled targets are omitted unless `includeDisabled` is set.',
        querystring: Type.Object({
            brainId: Type.Optional(ApId),
            includeDisabled: Type.Optional(Type.Boolean()),
        }),
    },
}

const GetTargetRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: TargetNameParams,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Resolve one registered prediction target by name.',
    },
}

const DeleteTargetRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-intelligence'],
        params: TargetNameParams,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Retire a target definition. Predictions already in the ledger are left untouched — they are the historical record of what was predicted, and retiring the question does not retract the answers.',
    },
}
