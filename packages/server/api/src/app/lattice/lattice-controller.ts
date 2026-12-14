import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ApId,
    ErrorCode,
    ExtractPatternsRequest,
    InferenceOp,
    Permission,
    PlatformUsageMetric,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { RateLimitOptions } from '@fastify/rate-limit'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { latticeExtractorService } from './lattice-extractor-service'
import { latticeMonitorService } from './lattice-monitor-service'
import { latticeRetrievalService } from './lattice-retrieval-service'
import { memoryClient } from '../memory-client'
import { memorySettingsService } from '../memory-settings/memory-settings.service'
import { projectService } from '../project/project-service'
import { databaseConnection } from '../database/database-connection'
import { MemoryFeature, MemoryMeter } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'

/** Rate limits — applied per-IP via the global rateLimitModule's
 *  redis-backed keyGenerator. Tuned for "operator drives this from the
 *  UI", not "bot abuses the endpoint".
 *
 *  /patterns/extract is the expensive path: a single call can fan
 *  across every contact in the project. 5/min is enough for an operator
 *  click-twice-by-accident pattern but bounds blast radius for a
 *  runaway script.
 *
 *  /monitor/tick is a cheap admin trigger but spamming it would still
 *  thrash the advisory lock and pollute audit logs. 10/min. */
const extractRateLimit: RateLimitOptions = { max: 5, timeWindow: '1 minute' }
const monitorTickRateLimit: RateLimitOptions = { max: 10, timeWindow: '1 minute' }
/** Offer-copy generation hits an LLM and bills tokens. 10/min/IP is
 *  generous for an operator clicking through their break queue (one
 *  click per row, ~10 rows per session) but bounds an accidental
 *  refresh-loop from running up the bill. */
const offerCopyRateLimit: RateLimitOptions = { max: 10, timeWindow: '1 minute' }
/** /send is the real money move — invokes the engagement-rule send path
 *  which can hit Twilio/SendGrid (real $). Tighter than offer-copy:
 *  6/min/IP. Idempotency on the event itself prevents the
 *  click-twice-by-accident from sending twice (returns the existing
 *  send instead), so this is just a budget guard against runaway scripts. */
const sendWinbackRateLimit: RateLimitOptions = { max: 6, timeWindow: '1 minute' }

/**
 * Lattice — REST surface for the pattern-intelligence layer.
 *
 * PR 1 ships the controller skeleton with the routes that PRs 2–5
 * will implement. Every endpoint currently returns 501 Not Implemented
 * with a self-describing payload so consumers (the react-ui Lattice
 * tab in PR 5, integration tests, and the Rust retrieval service in
 * PR 4) can wire against the real shape from day one.
 *
 * Surfaces, all under /v1/projects/:projectId/lattice/:
 *   POST /patterns/extract                 → PR 2 — pattern extractor
 *   GET  /patterns/:patternId              → PR 2
 *   GET  /contacts/:contactId/patterns     → PR 4 (TS shim) → Rust retrieval
 *   GET  /contacts/:contactId/context      → PR 4 (TS shim) → Rust retrieval
 *   POST /monitor/tick                     → PR 3 — manual monitor trigger
 *   GET  /monitor/status                   → PR 3
 */

const WriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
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
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

function notImplemented(route: string, landsIn: string) {
    return {
        error: 'NotImplemented',
        route,
        message: `Lattice route ${route} ships in ${landsIn}.`,
    }
}

function mapContextBundle(
    result: Awaited<ReturnType<typeof memoryClient.buildContext>>,
    fallbackSubject: { kind: string; externalId: string },
) {
        return {
            subject: result.subject
                ? { kind: result.subject.kind, externalId: result.subject.externalId }
                : fallbackSubject,
            profile: result.profile ? {
                rfmSegment: result.profile.rfmSegment ?? null,
                recencyScore: result.profile.recencyScore ?? null,
                frequencyScore: result.profile.frequencyScore ?? null,
                monetaryScore: result.profile.monetaryScore ?? null,
                topEntity: result.profile.topEntity ?? null,
                cadenceSummary: result.profile.cadenceSummary ?? null,
                risks: result.profile.risks.map((r) => ({
                    kind: r.kind,
                    description: r.description,
                    severity: r.severity,
                    sourcePatternId: r.sourcePatternId,
                })),
            } : null,
            patterns: result.patterns.map((p) => ({
                id: p.id,
                patternKind: p.patternKind,
                summary: p.summary,
                confidence: p.confidence,
                nextExpectedAt: p.nextExpectedAt ?? null,
            })),
            predictions: result.predictions.map((p) => ({
                patternId: p.patternId,
                patternKind: p.patternKind,
                description: p.description,
                expectedAt: p.expectedAt,
                confidence: p.confidence,
                windowMinutes: p.windowMinutes,
                sourceMemoryIds: p.sourceMemoryIds,
            })),
            memories: result.memories.map((m) => ({
                id: m.id,
                type: m.type,
                content: m.content,
                importance: m.importance,
                created: m.created,
            })),
            observations: result.observations.map((o) => ({
                id: o.id,
                content: o.content,
                proofCount: o.proofCount,
                sourceMemoryIds: o.sourceMemoryIds,
                created: o.created,
            })),
            provenance: result.provenance
                ? {
                    memoryIds: result.provenance.memoryIds,
                    patternIds: result.provenance.patternIds,
                    observationIds: result.provenance.observationIds,
                }
                : { memoryIds: [], patternIds: [], observationIds: [] },
            tokensEstimate: result.tokensEstimate,
            truncated: result.truncated,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
}

export const latticeController: FastifyPluginAsyncTypebox = async (app) => {

    app.post('/patterns/extract', {
        config: {
            ...WriteSecurity.config,
            rateLimit: extractRateLimit,
        },
        schema: {
            ...WriteSecurity.schema,
            description: 'Run pattern extraction. Defaults to mining memory items via the Rust engine (source=memories). Pass source=contact_events for the legacy TS path.',
            body: ExtractPatternsRequest,
        },
    }, async (req) => {
        const source = req.body.source ?? 'memories'
        if (source === 'memories') {
            // Rust path via the memory-retrieve gRPC service. The
            // engine handles subject extraction + per-subject mining
            // + write-back to clawdbot_memory_item with
            // kind="behavior_pattern".
            const platformId = await projectService.getPlatformId(req.params.projectId)
            const result = await memoryClient.mineMemories(
                {
                    subject: req.body.subject
                        ? { kind: req.body.subject.kind, externalId: req.body.subject.externalId }
                        : undefined,
                    windowDays: req.body.windowDays,
                    force: req.body.force ?? false,
                    platformId,
                    projectId: req.params.projectId,
                },
                { platformId, projectId: req.params.projectId },
            )
            // Shape the response so existing callers see the same
            // fields as the legacy path (extractor.run returns the
            // same counters). The patterns themselves are now memory
            // items — retrieve them via admin.list or admin.search.
            return {
                contactsScanned: result.subjectsProcessed,
                patternsCreated: result.patternsCreated,
                patternsRefreshed: result.patternsRefreshed,
                patternsDeactivated: result.patternsDeactivated,
                durationMs: Number(result.durationMs),
            }
        }
        return latticeExtractorService(req.log).run({
            projectId: req.params.projectId,
            request: req.body,
        })
    })

    app.get('/patterns/:patternId', {
        ...ReadSecurity,
        schema: {
            ...ReadSecurity.schema,
            description: 'Inspect a single pattern record.',
            params: Type.Object({ projectId: ApId, patternId: ApId }),
        },
    }, async (req) => {
        const item = await latticeExtractorService(req.log).getById({
            projectId: req.params.projectId,
            patternId: req.params.patternId,
        })
        if (!item) {
            // Throw structured error so the platform's error handler
            // returns a coded response shape rather than the bare
            // { error, patternId } object the previous shim returned.
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: req.params.patternId, entityType: 'BehaviorPattern' },
            })
        }
        return item
    })

    app.get('/contacts/:contactId/patterns', {
        ...ReadSecurity,
        schema: {
            ...ReadSecurity.schema,
            description: 'List active behavior patterns for a contact. Cursor-paginated — pass back the response\'s `next` value as `cursor` to fetch the next page.',
            params: Type.Object({ projectId: ApId, contactId: ApId }),
            querystring: Type.Object({
                activeOnly: Type.Optional(Type.Boolean()),
                limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
                cursor: Type.Optional(Type.String()),
            }),
        },
    }, async (req) => {
        return latticeRetrievalService(req.log).listContactPatterns({
            projectId: req.params.projectId,
            contactId: req.params.contactId,
            activeOnly: req.query.activeOnly,
            limit: req.query.limit,
            cursor: req.query.cursor,
        })
    })

    app.get('/contacts/:contactId/context', {
        ...ReadSecurity,
        schema: {
            ...ReadSecurity.schema,
            description: 'Rich subgraph: contact + active patterns + recent events + recent memories + entity/edge graph. TS in-process implementation today; cuts over to the super-memory Rust crate via gRPC in a follow-up PR.',
            params: Type.Object({ projectId: ApId, contactId: ApId }),
            querystring: Type.Object({
                asOf: Type.Optional(Type.String()),
                eventsLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
                memoriesLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
                graphHops: Type.Optional(Type.Number({ minimum: 1, maximum: 3 })),
            }),
        },
    }, async (req) => {
        return latticeRetrievalService(req.log).getContactContext({
            projectId: req.params.projectId,
            contactId: req.params.contactId,
            asOf: req.query.asOf,
            eventsLimit: req.query.eventsLimit,
            memoriesLimit: req.query.memoriesLimit,
            graphHops: req.query.graphHops,
        })
    })

    app.post('/monitor/tick', {
        config: {
            ...WriteSecurity.config,
            rateLimit: monitorTickRateLimit,
        },
        schema: {
            ...WriteSecurity.schema,
            description: 'Manually trigger the pattern-break monitor (cron-equivalent for testing).',
        },
    }, async (req) => {
        return latticeMonitorService(req.log).tick()
    })

    app.get('/monitor/status', {
        ...ReadSecurity,
        schema: {
            ...ReadSecurity.schema,
            description: 'Health: last tick timestamp, count of patterns due for the next check.',
        },
    }, async (req) => {
        return latticeMonitorService(req.log).status()
    })

    // GET /predictions/upcoming — platform-wide list of predicted next
    // events across every subject in the project, sourced from the
    // metadata.nextExpectedAt on confirmed behavior_pattern memories.
    // Pure SQL aggregation; no Rust round-trip. Status:
    //   - overdue: nextExpectedAt < now()  (subject broke their pattern)
    //   - upcoming: nextExpectedAt within `withinDays` of now()
    // Powers both (a) the no-input default view on the Predictions tab
    // and (b) the "memory breaks pattern" surface the operator asked
    // for. Ranked overdue-first (severity = days past expected), then
    // by date ascending.
    app.get('/predictions/upcoming', ListUpcomingPredictionsRoute, async (req) => {
        const platformId = req.principal.platform.id
        const withinDays = req.query.withinDays ?? 60
        const overdueDays = req.query.overdueDays ?? 30
        const limit = req.query.limit ?? 200
        const rows = await databaseConnection().query(
            `
            WITH active_patterns AS (
              SELECT
                m."id"                                                              AS pattern_id,
                (m."metadata"->'subject'->>'kind')                                  AS subject_kind,
                (m."metadata"->'subject'->>'externalId')                            AS subject_external_id,
                (m."metadata"->>'patternKind')                                      AS pattern_kind,
                (m."metadata"->>'summary')                                          AS summary,
                COALESCE((m."metadata"->>'confidence')::float, m."confidence")      AS confidence,
                NULLIF(m."metadata"->>'nextExpectedAt','')::timestamptz             AS next_expected_at,
                NULLIF(m."metadata"->>'lastObservedAt','')::timestamptz             AS last_observed_at,
                m."created"                                                         AS pattern_created
              FROM "clawdbot_memory_item" m
              WHERE m."platformId" = $1
                AND m."projectId"  = $2
                AND m."type"       = 'behavior_pattern'
                AND m."status"     = 'confirmed'
                AND (m."validTo" IS NULL OR m."validTo" > now())
                AND m."metadata"->'subject' IS NOT NULL
                AND m."metadata"->>'nextExpectedAt' IS NOT NULL
            )
            SELECT
              pattern_id,
              subject_kind,
              subject_external_id,
              pattern_kind,
              summary,
              confidence,
              next_expected_at,
              last_observed_at,
              EXTRACT(EPOCH FROM (next_expected_at - now())) / 86400.0 AS days_from_now,
              CASE
                WHEN next_expected_at < now() THEN 'overdue'
                ELSE 'upcoming'
              END AS status
            FROM active_patterns
            WHERE next_expected_at >= now() - ($3::int || ' days')::interval
              AND next_expected_at <= now() + ($4::int || ' days')::interval
            ORDER BY
              CASE WHEN next_expected_at < now() THEN 0 ELSE 1 END,  -- overdue first
              next_expected_at ASC
            LIMIT $5
            `,
            [platformId, req.params.projectId, overdueDays, withinDays, limit],
        )
        return {
            predictions: rows.map((r: {
                pattern_id: string
                subject_kind: string
                subject_external_id: string
                pattern_kind: string | null
                summary: string | null
                confidence: number | null
                next_expected_at: Date | string
                last_observed_at: Date | string | null
                days_from_now: number | string
                status: 'overdue' | 'upcoming'
            }) => ({
                patternId: r.pattern_id,
                subject: { kind: r.subject_kind, externalId: r.subject_external_id },
                patternKind: r.pattern_kind,
                summary: r.summary,
                confidence: r.confidence,
                nextExpectedAt: toIsoString(r.next_expected_at),
                lastObservedAt: r.last_observed_at ? toIsoString(r.last_observed_at) : null,
                daysFromNow: typeof r.days_from_now === 'string' ? Number(r.days_from_now) : r.days_from_now,
                status: r.status,
            })),
            generatedAt: new Date().toISOString(),
        }
    })

    // POST /predict — project future events for a subject by reading
    // their active behavior_pattern memories and extending each pattern
    // forward by its cadence. Returns ranked predictions with
    // confidence + source provenance. Backed by the Rust engine.
    app.post('/predict', PredictRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const quota = memoryQuotaService(req.log)
        await quota.assertWithinMeterLimit({
            platformId,
            feature: MemoryFeature.PREDICTIONS,
            meter: MemoryMeter.PREDICTIONS,
            metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
        })
        // Fill omitted knobs from the project's saved fine-tuning defaults; an
        // explicit per-request value always wins.
        const settings = await memorySettingsService.get(req.params.projectId)
        const result = await memoryClient.predict(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                horizonDays: req.body.horizonDays ?? settings.predict?.horizonDays,
                limit: req.body.limit ?? settings.predict?.limit,
                minConfidence: req.body.minConfidence ?? settings.predict?.minConfidence,
                occurrencesPerPattern: req.body.occurrencesPerPattern ?? settings.predict?.occurrencesPerPattern,
                emitEvents: req.body.emitEvents ?? false,
                imminentWithinHours: req.body.imminentWithinHours,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        void quota.trackUsage({
            platformId,
            meter: MemoryMeter.PREDICTIONS,
            properties: { project_id: req.params.projectId },
        })
        return {
            subject: result.subject
                ? { kind: result.subject.kind, externalId: result.subject.externalId }
                : { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
            predictions: result.predictions.map((p) => ({
                patternId: p.patternId,
                patternKind: p.patternKind,
                description: p.description,
                expectedAt: p.expectedAt,
                confidence: p.confidence,
                windowMinutes: p.windowMinutes,
                sourceMemoryIds: p.sourceMemoryIds,
            })),
            activePatternCount: result.activePatternCount,
            eventsEmitted: result.eventsEmitted,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    // POST /context — unified context bundle for an LLM. Aggregates
    // profile + patterns + predictions + memories + observations into
    // one token-budgeted payload. Now backed by the Rust engine via
    // gRPC (memoryClient.buildContext) — TS owns nothing but the
    // HTTP route shape.
    app.post('/context', ContextBuildRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.BUILD_CONTEXT,
            properties: { project_id: req.params.projectId },
        })
        const settings = await memorySettingsService.get(req.params.projectId)
        const result = await memoryClient.buildContext(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                include: req.body.include ?? [],
                maxTokens: req.body.maxTokens ?? settings.context?.maxTokens,
                memoryLimit: req.body.memoryLimit ?? settings.context?.memoryLimit,
                predictionLimit: req.body.predictionLimit ?? settings.context?.predictionLimit,
                excludeCategories: req.body.excludeCategories ?? [],
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return mapContextBundle(result, req.body.subject)
    })

    // POST /context/batch — build context bundles for many subjects (<=500)
    // in ONE call, replacing the N-round-trip bulk load. Backed by the engine
    // BatchBuildContext RPC. Bundles are returned in request order.
    app.post('/context/batch', BatchContextBuildRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.BUILD_CONTEXT_PER_SUBJECT,
            quantity: req.body.subjects?.length ?? 1,
            properties: { project_id: req.params.projectId },
        })
        const result = await memoryClient.batchBuildContext(
            {
                subjects: req.body.subjects.map((s) => ({ kind: s.kind, externalId: s.externalId })),
                include: req.body.include ?? [],
                maxTokens: req.body.maxTokens,
                memoryLimit: req.body.memoryLimit,
                predictionLimit: req.body.predictionLimit,
                excludeCategories: req.body.excludeCategories ?? [],
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            bundles: result.bundles.map((b, i) =>
                mapContextBundle(b, req.body.subjects[i] ?? req.body.subjects[0]),
            ),
        }
    })

    // POST /graph/query — point-in-time knowledge-graph query: edges valid AT
    // `asOf` (or current), filtered by subject/predicate. Backed by QueryGraph.
    app.post('/graph/query', GraphQueryRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.PREFETCH_RELATED,
            properties: { project_id: req.params.projectId },
        })
        const result = await memoryClient.queryGraph(
            {
                subjectId: req.body.subjectId,
                predicate: req.body.predicate,
                asOf: req.body.asOf,
                limit: req.body.limit,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            edges: result.edges.map((e) => ({
                id: e.id,
                subjectId: e.subjectId,
                predicate: e.predicate,
                objectId: e.objectId ?? null,
                objectLiteral: e.objectLiteral ?? null,
                weight: e.weight,
                validFrom: e.validFrom,
                validTo: e.validTo ?? null,
            })),
        }
    })

    // POST /profile — behavioral profile snapshot for a subject.
    // Reads active behavior_pattern memories and folds them into a
    // single payload: RFM segment, top entity, cadence summary, risk
    // signals. The non-temporal counterpart to /predict.
    app.post('/profile', GetProfileRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.PROFILE,
            properties: { project_id: req.params.projectId },
        })
        const result = await memoryClient.getProfile(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            subject: result.subject
                ? { kind: result.subject.kind, externalId: result.subject.externalId }
                : { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
            rfmSegment: result.rfmSegment ?? null,
            recencyScore: result.recencyScore ?? null,
            frequencyScore: result.frequencyScore ?? null,
            monetaryScore: result.monetaryScore ?? null,
            topEntity: result.topEntity ?? null,
            cadenceSummary: result.cadenceSummary ?? null,
            risks: result.risks.map((r) => ({
                kind: r.kind,
                description: r.description,
                severity: r.severity,
                sourcePatternId: r.sourcePatternId,
            })),
            // Line-item spend analytics. Null/empty for subjects whose events
            // carry no line items, so existing consumers see no change.
            // topSpendCategory is spend-weighted and intentionally distinct from
            // topEntity above, which is count-based — a cheap frequent add-on
            // wins the latter, a big-ticket item wins the former, and both are
            // real signals.
            topSpendCategory: result.topSpendCategory ?? null,
            topSpendShare: result.topSpendShare ?? null,
            totalSpend: result.totalSpend ?? null,
            categoryTrends: result.categoryTrends.map((t) => ({
                category: t.category,
                direction: t.direction,
                slopePerDay: t.slopePerDay,
            })),
            basket: result.basket
                ? {
                    dominantCategory: result.basket.dominantCategory ?? null,
                    distinctCategories: result.basket.distinctCategories,
                    avgLinesPerOrder: result.basket.avgLinesPerOrder,
                    avgOrderValue: result.basket.avgOrderValue,
                }
                : null,
            contributingPatternIds: result.contributingPatternIds,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    // POST /cohort — find subjects whose behavior looks like the
    // target's. Returns top-K nearest neighbors ranked by a blended
    // similarity score (RFM + entity Jaccard + pattern-kind Jaccard).
    app.post('/cohort', GetCohortRoute, async (req) => {
        const platformId = req.principal.platform.id
        const result = await memoryClient.getCohort(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                k: req.body.k ?? 10,
                minSimilarity: req.body.minSimilarity ?? 0,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            target: result.target
                ? { kind: result.target.kind, externalId: result.target.externalId }
                : req.body.subject,
            members: result.members.map((m) => ({
                subject: m.subject
                    ? { kind: m.subject.kind, externalId: m.subject.externalId }
                    : null,
                similarity: m.similarity,
                rfmSegment: m.rfmSegment,
                patternKinds: m.patternKinds,
            })),
            candidateCount: result.candidateCount,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    // POST /cohort/predict — aggregate predictions across the target's
    // cohort. "People like Sarah also ordered pizza on Fridays" with
    // full provenance back to which cohort members contributed.
    app.post('/cohort/predict', PredictByCohortRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.PREDICT_COHORT,
            properties: { project_id: req.params.projectId },
        })
        const result = await memoryClient.predictByCohort(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                cohortK: req.body.cohortK ?? 10,
                predictionLimit: req.body.predictionLimit ?? 10,
                minSimilarity: req.body.minSimilarity ?? 0,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            target: result.target
                ? { kind: result.target.kind, externalId: result.target.externalId }
                : req.body.subject,
            cohort: result.cohort.map((m) => ({
                subject: m.subject
                    ? { kind: m.subject.kind, externalId: m.subject.externalId }
                    : null,
                similarity: m.similarity,
                rfmSegment: m.rfmSegment,
                patternKinds: m.patternKinds,
            })),
            predictions: result.predictions.map((p) => ({
                patternKind: p.patternKind,
                description: p.description,
                expectedAt: p.expectedAt,
                confidence: p.confidence,
                windowMinutes: p.windowMinutes,
                supportingSubjects: p.supportingSubjects.map((s) => ({
                    kind: s.kind,
                    externalId: s.externalId,
                })),
                sourceMemoryIds: p.sourceMemoryIds,
            })),
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    // POST /discover — emergent behavior discovery across the project.
    // Clusters subjects by their feature vectors and returns dense, cohesive
    // clusters as behaviors nobody predefined, each with prevalence,
    // stability (cohesion), member subjects, and explainable evidence. The
    // engine abstains structurally: weak/loose clusters are dropped as noise.
    app.post('/discover', DiscoverBehaviorsRoute, async (req) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.DISCOVER_BEHAVIORS,
            properties: { project_id: req.params.projectId },
        })
        const result = await memoryClient.discoverBehaviors(
            {
                platformId,
                projectId: req.params.projectId,
                simThreshold: req.body.simThreshold,
                minClusterSize: req.body.minClusterSize,
                minStability: req.body.minStability,
                maxMembers: req.body.maxMembers,
                promote: req.body.promote ?? false,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            behaviors: result.behaviors.map((b) => ({
                label: b.label,
                prevalence: b.prevalence,
                stability: b.stability,
                size: b.size,
                memberSubjects: b.memberSubjects.map((s) => ({
                    kind: s.kind,
                    externalId: s.externalId,
                })),
                exemplarEvidence: b.exemplarEvidence,
            })),
            subjectsAnalyzed: result.subjectsAnalyzed,
            generatedAt: result.generatedAt,
            durationMs: Number(result.durationMs),
        }
    })

    // POST /estimate — run a deterministic estimator (e.g. PhenoAge bio-age)
    // over a subject's lab/biomarker signals. Wellness framing, not a
    // diagnosis. Backed by the Rust engine Estimate RPC.
    app.post('/estimate', EstimateRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        await memoryQuotaService(req.log).chargeInference({
            platformId,
            op: InferenceOp.ESTIMATE,
            properties: { project_id: req.params.projectId },
        })
        const r = await memoryClient.estimate(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                estimatorId: req.body.estimatorId,
                persist: req.body.persist ?? false,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            subject: r.subject
                ? { kind: r.subject.kind, externalId: r.subject.externalId }
                : { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
            estimatorId: r.estimatorId,
            ok: r.ok,
            value: r.value,
            unit: r.unit,
            contributors: r.contributors.map((c) => ({ signal: c.signal, contribution: c.contribution })),
            confidence: r.confidence,
            provenance: r.provenance,
            framing: r.framing,
            disclaimer: r.disclaimer,
            missingSignals: r.missingSignals,
        }
    })

    // GET /calibration — prediction reliability report: confidence buckets
    // mapped to realized hit-rates. Backed by the Rust engine GetCalibration.
    app.get('/calibration', GetCalibrationRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.getCalibration(
            { platformId, projectId: req.params.projectId, bucketCount: req.query.bucketCount },
            { platformId, projectId: req.params.projectId },
        )
        return {
            buckets: r.buckets.map((b) => ({
                lower: b.lower,
                upper: b.upper,
                patterns: b.patterns,
                predictions: b.predictions,
                hits: b.hits,
                misses: b.misses,
                realizedHitRate: b.realizedHitRate,
                hasData: b.hasData,
            })),
            totalPatterns: r.totalPatterns,
            totalPredictions: r.totalPredictions,
        }
    })

    // POST /events/emit — append an event to the durable log (idempotent;
    // matching alert rules fire synchronously). The write-side counterpart
    // to GET /predictions and the events poll. Backed by EmitEvent RPC.
    app.post('/events/emit', EmitEventRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.emitEvent(
            {
                eventType: req.body.eventType,
                subject: req.body.subject
                    ? { kind: req.body.subject.kind, externalId: req.body.subject.externalId }
                    : undefined,
                severity: req.body.severity ?? 'info',
                payloadJson: req.body.payloadJson ?? '{}',
                sourceMemoryIds: req.body.sourceMemoryIds ?? [],
                sourcePatternId: req.body.sourcePatternId,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            emitted: r.event != null,
            event: r.event
                ? {
                    id: r.event.id,
                    eventType: r.event.eventType,
                    severity: r.event.severity,
                    occurredAt: r.event.occurredAt,
                }
                : null,
            alertDispatches: r.alertDispatches,
        }
    })

    // POST /health/profile — biological ("health") age + condition
    // predictions for a subject. Screening indicators, not a diagnosis.
    // Requires the healthcare pack enabled on the project.
    app.post('/health/profile', GetHealthProfileRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.HEALTH_VERTICAL)
        return memoryClient.getHealthProfile(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
    })

    // POST /health/cohort-risk — condition prevalence among similar
    // patients (aggregate / de-identified base rates).
    app.post('/health/cohort-risk', GetCohortHealthRiskRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.HEALTH_VERTICAL)
        return memoryClient.getCohortHealthRisk(
            {
                subject: { kind: req.body.subject.kind, externalId: req.body.subject.externalId },
                k: req.body.k,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
    })

    // ── Outcome loop (closed-loop learning) ──────────────────────────
    // POST /decisions — record a decision (a choice informed by
    // patterns/predictions). Backed by RecordDecision RPC.
    app.post('/decisions', RecordDecisionRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.recordDecision(
            {
                subject: {
                    kind: req.body.subject.kind,
                    externalId: req.body.subject.externalId,
                },
                actor: req.body.actor ?? '',
                decisionType: req.body.decisionType ?? '',
                policy: req.body.policy ?? '',
                informedBy: (req.body.informedBy ?? []).map((x) => ({
                    memoryId: x.memoryId,
                    refType: x.refType ?? 'pattern',
                    weight: x.weight ?? 1,
                })),
                actionType: req.body.actionType ?? '',
                params: req.body.params ?? {},
                status: req.body.status ?? 'executed',
                occurredAt: req.body.occurredAt ?? '',
                metadata: req.body.metadata ?? {},
                idempotencyKey: req.body.idempotencyKey ?? '',
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        const d = r.decision
        return {
            decision: d
                ? {
                    decisionId: d.decisionId,
                    subject: d.subject
                        ? { kind: d.subject.kind, externalId: d.subject.externalId }
                        : null,
                    actor: d.actor,
                    decisionType: d.decisionType,
                    policy: d.policy,
                    informedBy: d.informedBy.map((x) => ({
                        memoryId: x.memoryId,
                        refType: x.refType,
                        weight: x.weight,
                    })),
                    actionType: d.actionType,
                    status: d.status,
                    occurredAt: d.occurredAt,
                    created: d.created,
                }
                : null,
        }
    })

    // POST /outcomes — record the realized outcome of a decision; folds
    // into the online calibrated confidence of its informing patterns.
    // Backed by RecordOutcome RPC.
    app.post('/outcomes', RecordOutcomeRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.recordOutcome(
            {
                decisionId: req.body.decisionId,
                subject: req.body.subject
                    ? { kind: req.body.subject.kind, externalId: req.body.subject.externalId }
                    : undefined,
                outcomeType: req.body.outcomeType ?? '',
                result: req.body.result,
                reward: req.body.reward ?? 0,
                realizedAt: req.body.realizedAt ?? '',
                attributionWindowSecs: req.body.attributionWindowSecs ?? 0,
                metadata: req.body.metadata ?? {},
                idempotencyKey: req.body.idempotencyKey ?? '',
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            outcomeId: r.outcomeId,
            updates: r.updates.map((u) => ({
                refId: u.refId,
                refType: u.refType,
                priorConfidence: u.priorConfidence,
                posteriorConfidence: u.posteriorConfidence,
                hits: u.hits,
                misses: u.misses,
            })),
        }
    })

    // GET /outcomes — list recorded outcomes for a subject (or the whole
    // scope). Backed by GetOutcomes RPC.
    app.get('/outcomes', GetOutcomesRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.getOutcomes(
            {
                subject:
                    req.query.subjectKind && req.query.subjectExternalId
                        ? {
                            kind: req.query.subjectKind,
                            externalId: req.query.subjectExternalId,
                        }
                        : undefined,
                decisionType: req.query.decisionType ?? '',
                actionType: req.query.actionType ?? '',
                limit: req.query.limit ?? 0,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            outcomes: r.outcomes.map((o) => ({
                outcomeId: o.outcomeId,
                decisionId: o.decisionId,
                subject: o.subject
                    ? { kind: o.subject.kind, externalId: o.subject.externalId }
                    : null,
                decisionType: o.decisionType,
                actionType: o.actionType,
                outcomeType: o.outcomeType,
                result: o.result,
                reward: o.reward,
                occurredAt: o.occurredAt,
                realizedAt: o.realizedAt,
            })),
        }
    })

    // GET /effectiveness — "what worked" roll-up per action_type /
    // decision_type / policy / pattern_kind. Backed by GetEffectiveness RPC.
    app.get('/effectiveness', GetEffectivenessRoute, async (req) => {
        const platformId = await projectService.getPlatformId(req.params.projectId)
        const r = await memoryClient.getEffectiveness(
            {
                groupBy: req.query.groupBy ?? 'action_type',
                minSupport: req.query.minSupport ?? 0,
                platformId,
                projectId: req.params.projectId,
            },
            { platformId, projectId: req.params.projectId },
        )
        return {
            rows: r.rows.map((x) => ({
                groupKey: x.groupKey,
                n: x.n,
                successRate: x.successRate,
                avgReward: x.avgReward,
                confidence: x.confidence,
            })),
        }
    })

}

const ListUpcomingPredictionsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List subjects with upcoming or overdue predicted events, ranked overdue-first. Powers the no-input Predictions tab and the "memory broke pattern" anomaly surface.',
        querystring: Type.Object({
            withinDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            overdueDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
        }),
    },
}

function toIsoString(v: Date | string): string {
    return v instanceof Date ? v.toISOString() : new Date(v).toISOString()
}

const EstimateRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Run a deterministic estimator (e.g. PhenoAge bio-age) over a subject\'s biomarker signals. Wellness estimate, not a diagnosis.',
        body: Type.Object({
            subject: Type.Object({ kind: Type.String(), externalId: Type.String() }),
            estimatorId: Type.String(),
            persist: Type.Optional(Type.Boolean()),
        }),
    },
}

const GetCalibrationRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Prediction calibration report: confidence buckets mapped to realized hit-rates.',
        querystring: Type.Object({
            bucketCount: Type.Optional(Type.Number({ minimum: 1, maximum: 20 })),
        }),
    },
}

const EmitEventRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Append an event to the durable log; matching alert rules fire synchronously.',
        body: Type.Object({
            eventType: Type.String(),
            subject: Type.Optional(Type.Object({ kind: Type.String(), externalId: Type.String() })),
            severity: Type.Optional(Type.String()),
            payloadJson: Type.Optional(Type.String()),
            sourceMemoryIds: Type.Optional(Type.Array(Type.String())),
            sourcePatternId: Type.Optional(Type.String()),
        }),
    },
}

const GetHealthProfileRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Health profile: biological ("health") age (PhenoAge core + composite adjustments) + condition predictions, from recorded biomarkers, demographics, and ICD-10 diagnoses. Screening indicators with provenance — not a diagnosis. Requires the @thinkfleet/pack-healthcare pack.',
        body: Type.Object({
            subject: Type.Object({ kind: Type.String(), externalId: Type.String() }),
        }),
    },
}

const GetCohortHealthRiskRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Cohort health outcomes: condition prevalence among the patients most similar by baseline features (age, sex, BMI, biomarkers). Aggregate / de-identified base rates. Requires the @thinkfleet/pack-healthcare pack.',
        body: Type.Object({
            subject: Type.Object({ kind: Type.String(), externalId: Type.String() }),
            k: Type.Optional(Type.Number({ minimum: 3, maximum: 200 })),
        }),
    },
}

const PredictRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Predict next-expected events for a subject from their active behavior patterns.',
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
            horizonDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
            minConfidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            // Forward view: project the next N firings per fixed-cadence pattern.
            occurrencesPerPattern: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
            // Predictions->events bridge: emit a `prediction.imminent` event for
            // each prediction due within `imminentWithinHours`.
            emitEvents: Type.Optional(Type.Boolean()),
            imminentWithinHours: Type.Optional(Type.Number({ minimum: 1, maximum: 720 })),
        }),
    },
}

const ContextReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
}

const ContextOptionFields = {
    include: Type.Optional(Type.Array(Type.Union([
        Type.Literal('profile'),
        Type.Literal('patterns'),
        Type.Literal('predictions'),
        Type.Literal('memories'),
        Type.Literal('observations'),
    ]))),
    maxTokens: Type.Optional(Type.Number({ minimum: 200, maximum: 16000 })),
    memoryLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    predictionLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
    excludeCategories: Type.Optional(Type.Array(Type.String())),
}

const ContextBuildRoute = {
    ...ContextReadSecurity,
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Build a unified context bundle for an LLM. Aggregates profile + active patterns + predictions + memories + observations for one subject, token-budgeted. Every claim provenanced.',
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
            ...ContextOptionFields,
        }),
    },
}

const BatchContextBuildRoute = {
    ...ContextReadSecurity,
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Build context bundles for many subjects (<=500) in one call — the bulk-load path. Bundles are returned in request order.',
        body: Type.Object({
            subjects: Type.Array(
                Type.Object({ kind: Type.String(), externalId: Type.String() }),
                { minItems: 1, maxItems: 500 },
            ),
            ...ContextOptionFields,
        }),
    },
}

const GraphQueryRoute = {
    ...ContextReadSecurity,
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Point-in-time knowledge-graph query: edges valid AT `asOf` (RFC3339) or current, filtered by subject/predicate. "What did we believe about X on date Y."',
        body: Type.Object({
            subjectId: Type.Optional(Type.String()),
            predicate: Type.Optional(Type.String()),
            asOf: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
        }),
    },
}

const GetProfileRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Behavioral profile snapshot: RFM segment + top entity + cadence summary + risk indicators, derived from the subject\'s active behavior patterns.',
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
        }),
    },
}

const GetCohortRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Find subjects whose behavior looks similar to the target. Returns top-K nearest neighbors ranked by a blended similarity score (RFM + entity Jaccard + pattern-kind Jaccard).',
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
            k: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
            minSimilarity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        }),
    },
}

const DiscoverBehaviorsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Discover emergent behaviors across the project — clusters of subjects that behave alike, each with prevalence, stability (cohesion), member subjects, and explainable evidence. Behaviors are not a fixed menu: the engine finds them from the data and abstains structurally, dropping weak or loose clusters as noise.',
        body: Type.Object({
            simThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            minClusterSize: Type.Optional(Type.Number({ minimum: 2, maximum: 1000 })),
            minStability: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            maxMembers: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
            // Persist each discovered behavior as a behavior_pattern on its
            // member subjects, so it joins their profile and feeds cohort +
            // prediction features. Default false — discovery stays read-only
            // unless promotion is asked for. The engine has supported this all
            // along; the stale generated client simply never sent the field, so
            // it was unreachable from the API until now.
            promote: Type.Optional(Type.Boolean()),
        }),
    },
}

const PredictByCohortRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Cohort-aware predictions: "people like the target also did X" with full provenance back to which cohort members contributed. Predictions reinforce when multiple cohort members exhibit the same pattern.',
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
            cohortK: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
            predictionLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
            minSimilarity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        }),
    },
}

// ── Outcome loop route configs ───────────────────────────────────────

const RecordDecisionRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Record a decision (a choice informed by patterns/predictions) for closed-loop learning. Domain-agnostic: subject/decision/action/reward only. Idempotent on idempotencyKey.',
        body: Type.Object({
            subject: Type.Object({ kind: Type.String(), externalId: Type.String() }),
            actor: Type.Optional(Type.String()),
            decisionType: Type.Optional(Type.String()),
            policy: Type.Optional(Type.String()),
            informedBy: Type.Optional(
                Type.Array(
                    Type.Object({
                        memoryId: Type.String(),
                        refType: Type.Optional(Type.String()),
                        weight: Type.Optional(Type.Number()),
                    }),
                ),
            ),
            actionType: Type.Optional(Type.String()),
            params: Type.Optional(Type.Record(Type.String(), Type.String())),
            status: Type.Optional(Type.String()),
            occurredAt: Type.Optional(Type.String()),
            metadata: Type.Optional(Type.Record(Type.String(), Type.String())),
            idempotencyKey: Type.Optional(Type.String()),
        }),
    },
}

const RecordOutcomeRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Record the realized outcome of a decision; folds the result into the online calibrated confidence of every pattern the decision was informed_by. Idempotent on idempotencyKey.',
        body: Type.Object({
            decisionId: Type.String(),
            subject: Type.Optional(Type.Object({ kind: Type.String(), externalId: Type.String() })),
            outcomeType: Type.Optional(Type.String()),
            result: Type.String(),
            reward: Type.Optional(Type.Number()),
            realizedAt: Type.Optional(Type.String()),
            attributionWindowSecs: Type.Optional(Type.Number()),
            metadata: Type.Optional(Type.Record(Type.String(), Type.String())),
            idempotencyKey: Type.Optional(Type.String()),
        }),
    },
}

const GetOutcomesRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List recorded outcomes for a subject (omit subject params for scope-wide), newest first.',
        querystring: Type.Object({
            subjectKind: Type.Optional(Type.String()),
            subjectExternalId: Type.Optional(Type.String()),
            decisionType: Type.Optional(Type.String()),
            actionType: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
        }),
    },
}

const GetEffectivenessRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['lattice'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'What-worked roll-up: success rate, average reward, and Beta-Binomial posterior confidence grouped by action_type | decision_type | policy | pattern_kind. Per-scope only.',
        querystring: Type.Object({
            groupBy: Type.Optional(Type.String()),
            minSupport: Type.Optional(Type.Number({ minimum: 1 })),
        }),
    },
}
