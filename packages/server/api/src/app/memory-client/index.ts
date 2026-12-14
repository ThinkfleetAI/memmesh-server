// Thin async client wrapper around the generated MemoryClient.
//
// Why exist: the generated client is callback-style (legacy gRPC API).
// We expose a promise-returning facade so service code stays linear,
// and we centralize the tenancy metadata injection in one place.
//
// MEMORY_GRPC_URL env var picks the target — defaults to localhost
// for dev. In QA/prod the chart sets it to the in-cluster Service
// DNS (e.g. memory-retrieve:50051).

import { ChannelCredentials, Metadata } from '@grpc/grpc-js';

import {
  BudgetGateRequest,
  BudgetState,
  Entity,
  ExtractAndWireRequest,
  ExtractAndWireResponse,
  HealthResponse,
  MemoryClient as GrpcMemoryClient,
  MemoryItem,
  MineMemoriesRequest,
  MineMemoriesResult,
  IngestMediaRequest,
  IngestMediaResult,
  ObserveRequest,
  ObserveResponse,
  AlertFire,
  AlertRule,
  BuildContextRequest,
  ContextBundle,
  CreateAlertRuleRequest,
  DeleteAlertRuleRequest,
  DeleteAlertRuleResult,
  EmitEventRequest,
  EmitEventResult,
  AuditEventRecord,
  ExportSubjectRequest,
  GetCohortRequest,
  GetCohortResult,
  HardDeleteSubjectRequest,
  HardDeleteSubjectResult,
  ListAuditEventsRequest,
  ListAuditEventsResult,
  ListPacksRequest,
  ListPacksResult,
  GetAlertRuleRequest,
  GetProfileRequest,
  RecordTraceRequest,
  RecordTraceResponse,
  BacktestRequest,
  BacktestResult,
  WhatIfRequest,
  WhatIfResult,
  InduceProceduresRequest,
  InduceProceduresResult,
  MatchProceduresRequest,
  MatchProceduresResult,
  DefineTargetRequest,
  DeleteTargetRequest,
  DeleteTargetResult,
  GetTargetRequest,
  ListTargetsRequest,
  ListTargetsResult,
  PredictionTargetDef,
  ListAlertFiresRequest,
  ListAlertFiresResult,
  ListAlertRulesRequest,
  ListAlertRulesResult,
  PollEventsRequest,
  PollEventsResult,
  PredictByCohortRequest,
  PredictByCohortResult,
  PredictRequest,
  PredictResult,
  DiscoverBehaviorsRequest,
  DiscoverBehaviorsResult,
  GetStatsRequest,
  StatsReport,
  EstimateRequest,
  EstimateResult,
  BackfillRequest,
  BackfillResult,
  ConsolidateRequest,
  ConsolidateResult,
  ReflectRequest,
  ReflectResult,
  PrefetchRelatedRequest,
  QueryGraphRequest,
  QueryGraphResult,
  BatchBuildContextRequest,
  BatchContextBundle,
  GetCalibrationRequest,
  CalibrationReport,
  Profile,
  RecordCostRequest,
  SubjectExport,
  UpdateAlertRuleRequest,
  ResolveEntityRequest,
  SaveRequest,
  SearchRequest,
  SearchResponse,
  GetHealthProfileRequest,
  HealthProfile,
  GetCohortHealthRiskRequest,
  CohortHealthRisk,
  AttributeDef,
  QueryAttributeDefsRequest,
  QueryAttributeDefsResult,
  SaveTypedObservationsRequest,
  IngestReport,
  QueryTypedObservationsRequest,
  QueryTypedObservationsResult,
  GetAccumulatorRequest,
  Accumulator,
  RecordDecisionRequest,
  RecordDecisionResponse,
  RecordOutcomeRequest,
  RecordOutcomeResponse,
  GetOutcomesRequest,
  GetOutcomesResponse,
  GetEffectivenessRequest,
  GetEffectivenessResponse,
  GetRetrievalWeightsRequest,
  SetRetrievalWeightsRequest,
  RetrievalWeights,
} from './generated/memory';
import {
  MEMORY_SERVICE_TOKEN_METADATA_KEY,
  memoryServiceTokenFor,
} from './service-token';

export type MemoryTenant = {
  platformId: string;
  userId?: string;
  projectId?: string;
  /** Super-admin behind an impersonated session (from
   * `principal.impersonatedBy`). Sent as `x-impersonator-id` so the engine
   * attributes audit rows to the real actor. */
  impersonator?: string;
};

const target = process.env.MEMORY_GRPC_URL ?? 'localhost:50051';
const credentials =
  process.env.MEMORY_GRPC_TLS === 'true'
    ? ChannelCredentials.createSsl()
    : ChannelCredentials.createInsecure();

// Singleton client. gRPC channel multiplexes streams over a single
// HTTP/2 connection per target; one instance is the right shape.
const client = new GrpcMemoryClient(target, credentials);

// The x-* tenant headers are kept for engines that do not yet verify the
// token, but they are NOT a trust boundary on their own: the engine must take
// the tenant from the verified `x-memory-service-token` claims (and reject a
// request whose headers disagree with them). See ./service-token.ts.
export function buildMetadata(tenant: MemoryTenant): Metadata {
  const md = new Metadata();
  md.set('x-platform-id', tenant.platformId);
  if (tenant.userId) md.set('x-user-id', tenant.userId);
  if (tenant.projectId) md.set('x-project-id', tenant.projectId);
  if (tenant.impersonator) md.set('x-impersonator-id', tenant.impersonator);
  const token = memoryServiceTokenFor(tenant);
  if (token) md.set(MEMORY_SERVICE_TOKEN_METADATA_KEY, token);
  return md;
}

// ── Promise wrappers ────────────────────────────────────────────────

function call<Req, Res>(
  method: (
    req: Req,
    md: Metadata,
    cb: (err: Error | null, res: Res) => void
  ) => unknown,
  req: Req,
  tenant: MemoryTenant
): Promise<Res> {
  return new Promise((resolve, reject) => {
    method.call(client, req, buildMetadata(tenant), (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

export const memoryClient = {
  save(req: SaveRequest, tenant: MemoryTenant): Promise<MemoryItem> {
    return call(client.save, req, tenant);
  },
  observe(req: ObserveRequest, tenant: MemoryTenant): Promise<ObserveResponse> {
    return call(client.observe, req, tenant);
  },
  ingestMedia(
    req: IngestMediaRequest,
    tenant: MemoryTenant
  ): Promise<IngestMediaResult> {
    return call(client.ingestMedia, req, tenant);
  },
  search(req: SearchRequest, tenant: MemoryTenant): Promise<SearchResponse> {
    return call(client.search, req, tenant);
  },
  resolveOrCreateEntity(
    req: ResolveEntityRequest,
    tenant: MemoryTenant
  ): Promise<Entity> {
    return call(client.resolveOrCreateEntity, req, tenant);
  },
  extractAndWire(
    req: ExtractAndWireRequest,
    tenant: MemoryTenant
  ): Promise<ExtractAndWireResponse> {
    return call(client.extractAndWire, req, tenant);
  },
  budgetGate(
    req: BudgetGateRequest,
    tenant: MemoryTenant
  ): Promise<BudgetState> {
    return call(client.budgetGate, req, tenant);
  },
  recordCost(
    req: RecordCostRequest,
    tenant: MemoryTenant
  ): Promise<BudgetState> {
    return call(client.recordCost, req, tenant);
  },
  health(tenant: MemoryTenant): Promise<HealthResponse> {
    return call(client.health, {}, tenant);
  },
  mineMemories(
    req: MineMemoriesRequest,
    tenant: MemoryTenant
  ): Promise<MineMemoriesResult> {
    return call(client.mineMemories, req, tenant);
  },
  predict(req: PredictRequest, tenant: MemoryTenant): Promise<PredictResult> {
    return call(client.predict, req, tenant);
  },
  discoverBehaviors(
    req: DiscoverBehaviorsRequest,
    tenant: MemoryTenant
  ): Promise<DiscoverBehaviorsResult> {
    return call(client.discoverBehaviors, req, tenant);
  },
  getProfile(req: GetProfileRequest, tenant: MemoryTenant): Promise<Profile> {
    return call(client.getProfile, req, tenant);
  },
  // ── Reasoning: procedures ──────────────────────────────────────────
  // matchProcedures answers "which method applies to this task", reading a
  // procedure's declared whenToUse trigger rather than ranking by embedding.
  // It returns an EMPTY list when nothing applies — the expected outcome for
  // most tasks, not an error.
  matchProcedures(
    req: MatchProceduresRequest,
    tenant: MemoryTenant
  ): Promise<MatchProceduresResult> {
    return call(client.matchProcedures, req, tenant);
  },
  induceProcedures(
    req: InduceProceduresRequest,
    tenant: MemoryTenant
  ): Promise<InduceProceduresResult> {
    return call(client.induceProcedures, req, tenant);
  },
  // ── Prediction operations ──────────────────────────────────────────
  // backtest replays the predictor over a subject's own history; with
  // persist=true it writes the resolved pairs to the ledger, which is the only
  // way a tenant gets calibration data without waiting one horizon per sample.
  backtest(req: BacktestRequest, tenant: MemoryTenant): Promise<BacktestResult> {
    return call(client.backtest, req, tenant);
  },
  // ── Reasoning traces ───────────────────────────────────────────────
  // The entry point of the reasoning loop: capture -> induce -> match. Without
  // this the other two have nothing to work on, which is why the trace corpus
  // sat empty — the engine RPC shipped with nothing exposing it.
  recordTrace(
    req: RecordTraceRequest,
    tenant: MemoryTenant
  ): Promise<RecordTraceResponse> {
    return call(client.recordTrace, req, tenant);
  },
  // whatIf re-runs the SAME estimator over a history with hypothesized events
  // spliced in. Associational, not causal — the caveat rides in `verdict`.
  whatIf(req: WhatIfRequest, tenant: MemoryTenant): Promise<WhatIfResult> {
    return call(client.whatIf, req, tenant);
  },
  // ── Prediction target registry ─────────────────────────────────────
  // A declared target as a durable, named object: what `predict({targetName})`
  // resolves, and what calibration is measured against over time.
  defineTarget(
    req: DefineTargetRequest,
    tenant: MemoryTenant
  ): Promise<PredictionTargetDef> {
    return call(client.defineTarget, req, tenant);
  },
  listTargets(
    req: ListTargetsRequest,
    tenant: MemoryTenant
  ): Promise<ListTargetsResult> {
    return call(client.listTargets, req, tenant);
  },
  getTarget(
    req: GetTargetRequest,
    tenant: MemoryTenant
  ): Promise<PredictionTargetDef> {
    return call(client.getTarget, req, tenant);
  },
  deleteTarget(
    req: DeleteTargetRequest,
    tenant: MemoryTenant
  ): Promise<DeleteTargetResult> {
    return call(client.deleteTarget, req, tenant);
  },
  // ── Phase 3i events ────────────────────────────────────────────────
  emitEvent(
    req: EmitEventRequest,
    tenant: MemoryTenant
  ): Promise<EmitEventResult> {
    return call(client.emitEvent, req, tenant);
  },
  pollEvents(
    req: PollEventsRequest,
    tenant: MemoryTenant
  ): Promise<PollEventsResult> {
    return call(client.pollEvents, req, tenant);
  },
  // ── Phase 3j alerts ────────────────────────────────────────────────
  createAlertRule(
    req: CreateAlertRuleRequest,
    tenant: MemoryTenant
  ): Promise<AlertRule> {
    return call(client.createAlertRule, req, tenant);
  },
  listAlertRules(
    req: ListAlertRulesRequest,
    tenant: MemoryTenant
  ): Promise<ListAlertRulesResult> {
    return call(client.listAlertRules, req, tenant);
  },
  getAlertRule(
    req: GetAlertRuleRequest,
    tenant: MemoryTenant
  ): Promise<AlertRule> {
    return call(client.getAlertRule, req, tenant);
  },
  updateAlertRule(
    req: UpdateAlertRuleRequest,
    tenant: MemoryTenant
  ): Promise<AlertRule> {
    return call(client.updateAlertRule, req, tenant);
  },
  deleteAlertRule(
    req: DeleteAlertRuleRequest,
    tenant: MemoryTenant
  ): Promise<DeleteAlertRuleResult> {
    return call(client.deleteAlertRule, req, tenant);
  },
  listAlertFires(
    req: ListAlertFiresRequest,
    tenant: MemoryTenant
  ): Promise<ListAlertFiresResult> {
    return call(client.listAlertFires, req, tenant);
  },
  // ── Context Builder ────────────────────────────────────────────────
  buildContext(
    req: BuildContextRequest,
    tenant: MemoryTenant
  ): Promise<ContextBundle> {
    return call(client.buildContext, req, tenant);
  },
  // ── Phase 3f compliance ────────────────────────────────────────────
  exportSubject(
    req: ExportSubjectRequest,
    tenant: MemoryTenant
  ): Promise<SubjectExport> {
    return call(client.exportSubject, req, tenant);
  },
  hardDeleteSubject(
    req: HardDeleteSubjectRequest,
    tenant: MemoryTenant
  ): Promise<HardDeleteSubjectResult> {
    return call(client.hardDeleteSubject, req, tenant);
  },
  listAuditEvents(
    req: ListAuditEventsRequest,
    tenant: MemoryTenant
  ): Promise<ListAuditEventsResult> {
    return call(client.listAuditEvents, req, tenant);
  },
  listPacks(
    req: ListPacksRequest,
    tenant: MemoryTenant
  ): Promise<ListPacksResult> {
    return call(client.listPacks, req, tenant);
  },
  // ── Phase 5 cohort ────────────────────────────────────────────
  getCohort(
    req: GetCohortRequest,
    tenant: MemoryTenant
  ): Promise<GetCohortResult> {
    return call(client.getCohort, req, tenant);
  },
  predictByCohort(
    req: PredictByCohortRequest,
    tenant: MemoryTenant
  ): Promise<PredictByCohortResult> {
    return call(client.predictByCohort, req, tenant);
  },
  // ── Observability / analytics ──────────────────────────────────────
  getStats(req: GetStatsRequest, tenant: MemoryTenant): Promise<StatsReport> {
    return call(client.getStats, req, tenant);
  },
  // ── Risk inference (wellness/bio-age estimators, e.g. PhenoAge) ─────
  estimate(
    req: EstimateRequest,
    tenant: MemoryTenant
  ): Promise<EstimateResult> {
    return call(client.estimate, req, tenant);
  },
  // ── Embedding backfill (vectorize items missing an embedding) ──────
  backfill(
    req: BackfillRequest,
    tenant: MemoryTenant
  ): Promise<BackfillResult> {
    return call(client.backfill, req, tenant);
  },
  // ── Semantic dedup (collapse near-duplicate memories) ──────────────
  consolidate(
    req: ConsolidateRequest,
    tenant: MemoryTenant
  ): Promise<ConsolidateResult> {
    return call(client.consolidate, req, tenant);
  },
  // ── Reflection / insight synthesis ─────────────────────────────────
  reflect(req: ReflectRequest, tenant: MemoryTenant): Promise<ReflectResult> {
    return call(client.reflect, req, tenant);
  },
  // ── Predictive (spreading-activation) prefetch over the KG ─────────
  prefetchRelated(
    req: PrefetchRelatedRequest,
    tenant: MemoryTenant
  ): Promise<SearchResponse> {
    return call(client.prefetchRelated, req, tenant);
  },
  // ── Point-in-time knowledge-graph query ────────────────────────────
  queryGraph(
    req: QueryGraphRequest,
    tenant: MemoryTenant
  ): Promise<QueryGraphResult> {
    return call(client.queryGraph, req, tenant);
  },
  // ── Batch context assembly (bulk load, <=500 subjects) ─────────────
  batchBuildContext(
    req: BatchBuildContextRequest,
    tenant: MemoryTenant
  ): Promise<BatchContextBundle> {
    return call(client.batchBuildContext, req, tenant);
  },
  // ── Prediction calibration report (confidence buckets -> hit rates) ─
  getCalibration(
    req: GetCalibrationRequest,
    tenant: MemoryTenant
  ): Promise<CalibrationReport> {
    return call(client.getCalibration, req, tenant);
  },
  // ── Health vertical (opt-in @thinkfleet/pack-healthcare) ──────────
  getHealthProfile(
    req: GetHealthProfileRequest,
    tenant: MemoryTenant
  ): Promise<HealthProfile> {
    return call(client.getHealthProfile, req, tenant);
  },
  getCohortHealthRisk(
    req: GetCohortHealthRiskRequest,
    tenant: MemoryTenant
  ): Promise<CohortHealthRisk> {
    return call(client.getCohortHealthRisk, req, tenant);
  },
  // ── Typed attributes (structured/numeric data the engine reasons over) ──
  upsertAttributeDef(
    req: AttributeDef,
    tenant: MemoryTenant
  ): Promise<AttributeDef> {
    return call(client.upsertAttributeDef, req, tenant);
  },
  queryAttributeDefs(
    req: QueryAttributeDefsRequest,
    tenant: MemoryTenant
  ): Promise<QueryAttributeDefsResult> {
    return call(client.queryAttributeDefs, req, tenant);
  },
  saveTypedObservations(
    req: SaveTypedObservationsRequest,
    tenant: MemoryTenant
  ): Promise<IngestReport> {
    return call(client.saveTypedObservations, req, tenant);
  },
  queryTypedObservations(
    req: QueryTypedObservationsRequest,
    tenant: MemoryTenant
  ): Promise<QueryTypedObservationsResult> {
    return call(client.queryTypedObservations, req, tenant);
  },
  getAccumulator(
    req: GetAccumulatorRequest,
    tenant: MemoryTenant
  ): Promise<Accumulator> {
    return call(client.getAccumulator, req, tenant);
  },
  // ── Outcome loop (closed-loop learning) ──────────────────────────
  recordDecision(
    req: RecordDecisionRequest,
    tenant: MemoryTenant
  ): Promise<RecordDecisionResponse> {
    return call(client.recordDecision, req, tenant);
  },
  recordOutcome(
    req: RecordOutcomeRequest,
    tenant: MemoryTenant
  ): Promise<RecordOutcomeResponse> {
    return call(client.recordOutcome, req, tenant);
  },
  getOutcomes(
    req: GetOutcomesRequest,
    tenant: MemoryTenant
  ): Promise<GetOutcomesResponse> {
    return call(client.getOutcomes, req, tenant);
  },
  getEffectiveness(
    req: GetEffectivenessRequest,
    tenant: MemoryTenant
  ): Promise<GetEffectivenessResponse> {
    return call(client.getEffectiveness, req, tenant);
  },
  // ── Retrieval tuning (fine-tune the engine on your data) ────────────
  getRetrievalWeights(
    req: GetRetrievalWeightsRequest,
    tenant: MemoryTenant
  ): Promise<RetrievalWeights> {
    return call(client.getRetrievalWeights, req, tenant);
  },
  setRetrievalWeights(
    req: SetRetrievalWeightsRequest,
    tenant: MemoryTenant
  ): Promise<RetrievalWeights> {
    return call(client.setRetrievalWeights, req, tenant);
  },
};
