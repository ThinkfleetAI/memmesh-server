import {
  ProjectResourceType,
  securityAccess,
} from '@activepieces/server-shared';
import {
  ApId,
  BRAIN_ID_MAX_LENGTH,
  ConfirmMemoryRequest,
  CreateMemoryEdgeRequest,
  CreateMemoryEntityRequest,
  CreateMemoryItemRequest,
  DEFAULT_PRECEDENCE_POLICY,
  InferenceOp,
  ListMemoryRequest,
  MemoryEdgeAssertionSource,
  MemoryEdgeRetirementKind,
  MemoryEntityType,
  MemoryFeedbackRating,
  MemoryImpact,
  MemoryItemSource,
  MemoryItemType,
  MemoryPrecedencePolicy,
  MAX_REWRITE_CHARS,
  MemoryScope,
  MemoryStatus,
  Permission,
  PrincipalType,
  PROCEDURE_PACKS,
  PromoteMemoryRequest,
  renderProcedureContent,
  resolvePacks,
  RetireMemoryEdgeRequest,
  ReviseMemoryEdgeRequest,
  SERVICE_KEY_SECURITY_OPENAPI,
  TraverseGraphRequest,
  UpdateMemoryItemRequest,
} from '@activepieces/shared';
import {
  FastifyPluginAsyncTypebox,
  Type,
} from '@fastify/type-provider-typebox';
import { agentMemoryService, MEMORY_EMBEDDING_DIM } from './agent-memory-item-service';
import { backfillDepKeys, refreshDepKeyStats } from './dep-backfill-service';
import { backfillTemporalAnnotations } from './temporal-annotate-backfill';
import { backfillTemporalVariants } from './temporal-variant-index';
import { backfillKgFactIndex } from './kg-fact-index';
import { backfillMemoryAxes } from './memory-axes-backfill';
import { extractSession, loadSessions } from './session-extraction-service';
import { writeSessionExtractions } from './session-extraction-writer';
import { backfillQueryIndex } from './query-index-backfill';
import { backfillDepKgEdges } from './dep-kg-writer-service';
import { backfillEntityCanonicalisation } from './entity-canonicalisation-backfill';
import {
  isMemoryExtractionEnabled,
  isMemoryExtractionEnabledForProject,
  memoryGraphService,
  setProjectExtractionDisabled,
} from './memory-graph-service';
import { memoryAuditService } from './memory-audit-service';
import { memoryConsolidatorService } from './memory-consolidator-service';
import {
  extractSessionLearning,
  persistSessionLearning,
  sessionLearningEnabled,
} from './agent-session-learning-service';
import { consolidationCandidateService } from './consolidation-candidate-service';
import { memoryClient } from '../../memory-client';
import { memorySettingsService } from '../../memory-settings/memory-settings.service';
import { MemoryFeature } from './billing/memory-entitlements';
import { memoryQuotaService } from './billing/memory-quota.service';
import { readableAudiences } from './memory-audience';

/**
 * Admin memory management controller.
 * Provides platform-level and project-level memory CRUD, review queue,
 * promote/demote, and statistics.
 *
 * Mounted at: /v1/projects/:projectId/admin/memory
 */
export const adminMemoryController: FastifyPluginAsyncTypebox = async (app) => {
  // GET / — list all memories in the project (admin view with full filtering)
  app.get('/', AdminListRoute, async (req) => {
    return agentMemoryService(req.log).list({
      projectId: req.projectId,
      platformId: req.principal.platform.id,
      type: req.query.type as MemoryItemType | undefined,
      scope: req.query.scope as MemoryScope | undefined,
      status: req.query.status as MemoryStatus | undefined,
      chatbotId: req.query.chatbotId,
      chatIdentityId: req.query.chatIdentityId,
      locationId: req.query.locationId,
      brainId: req.query.brainId,
      workingMemoryOnly: req.query.workingMemoryOnly,
      subjectId: req.query.subjectId,
      predicate: req.query.predicate,
      asOf: req.query.asOf,
      limit: req.query.limit,
      offset: req.query.offset,
    });
  });

  // GET /platform — list platform-level memories (shared across all projects)
  app.get('/platform', PlatformMemoryListRoute, async (req) => {
    return agentMemoryService(req.log).list({
      projectId: null,
      platformId: req.principal.platform.id,
      scope: MemoryScope.PLATFORM,
      status: req.query.status as MemoryStatus | undefined,
      limit: req.query.limit,
      offset: req.query.offset,
    });
  });

  // GET /review — list memories pending review (pending status or flagged by feedback)
  app.get('/review', ReviewQueueRoute, async (req) => {
    return agentMemoryService(req.log).listPendingReview({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      limit: req.query.limit,
      offset: req.query.offset,
    });
  });

  // GET /stats — memory statistics for admin dashboard
  app.get('/stats', StatsRoute, async (req) => {
    return agentMemoryService(req.log).getStats({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
  });

  // GET /insights — per-subject recency / silence / importance aggregated
  // over the full corpus (powers the dashboard Insights cards; any kind).
  app.get('/insights', InsightsRoute, async (req) => {
    return agentMemoryService(req.log).getSubjectInsights({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
  });

  // POST / — admin create a memory (any scope)
  app.post('/', AdminCreateRoute, async (req) => {
    const projectId =
      req.body.scope === MemoryScope.PLATFORM ? null : req.projectId;
    return agentMemoryService(req.log).create({
      projectId,
      platformId: req.principal.platform.id,
      request: {
        ...req.body,
        source: MemoryItemSource.ADMIN_CREATED,
      },
    });
  });

  // GET /:memoryId — fetch a single memory by id.
  // Declared after the static routes (/stats, /platform, /review, ...) so they
  // keep winning the match; Fastify's radix router prefers static over param
  // regardless, but the ordering keeps that obvious to the next reader.
  app.get('/:memoryId', AdminGetRoute, async (req) => {
    return agentMemoryService(req.log).getOne({
      id: req.params.memoryId,
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
  });

  // PATCH /:memoryId — admin edit any memory
  app.patch('/:memoryId', AdminUpdateRoute, async (req) => {
    return agentMemoryService(req.log).update({
      id: req.params.memoryId,
      platformId: req.principal.platform.id,
      projectId: null, // Admin can edit across scopes
      request: req.body,
    });
  });

  // POST /:memoryId/confirm — confirm or reject a pending memory
  app.post('/:memoryId/confirm', AdminConfirmRoute, async (req) => {
    return agentMemoryService(req.log).setStatus({
      id: req.params.memoryId,
      projectId: null,
      status: req.body.status,
      userId: req.principal.id,
    });
  });

  // POST /:memoryId/promote — promote/demote a memory to a different scope
  app.post('/:memoryId/promote', PromoteRoute, async (req) => {
    return agentMemoryService(req.log).promote({
      id: req.params.memoryId,
      platformId: req.principal.platform.id,
      targetScope: req.body.targetScope,
      targetProjectId: req.body.targetProjectId ?? null,
    });
  });

  // POST /dep-backfill — populate the dependency-key columns for memories
  // that predate them.
  //
  // A BACKFILL, NOT A RE-INGEST. The columns are derived from `content`, so
  // nothing about the memory changes. Re-ingesting the source conversations
  // would be worse than useless: the extraction ledger suppresses duplicate
  // imports, so it would store nothing while reporting success.
  //
  // Idempotent and resumable — the selection is `depPredicates IS NULL`, so
  // the column is its own ledger and an interrupted run picks up where it
  // stopped. Call repeatedly until `done` is true.
  // POST /query-index-backfill — doc2query: generate the QUESTIONS each memory
  // answers and index them alongside it.
  //
  // Addresses the single largest failure bucket. Roughly half of all failures
  // are "the gold memory was never retrieved", and that bucket is neither a
  // storage nor a ranking problem: queried with its OWN text, unreachable gold
  // is found 88 times out of 88, 73 of them at rank 1. The question just does
  // not look like the memory —
  //
  //   Q:    "When did John resume playing drums in his adulthood?"
  //   gold: "I've been playing for a month now, it's been tough but fun."
  //
  // Idempotent and resumable: selection is "memories with no rows in
  // memory_query_index", so the index is its own ledger and an interrupted run
  // resumes exactly where it stopped. Call until `done` is true.
  //
  // Generation goes through the LiteLLM gateway so spend lands on the Lago
  // wallet. That is not a preference — a corpus-wide sweep is the largest
  // single LLM cost in the product, and the provider-SDK path it replaced is a
  // stub that throws, so an unmetered version would also have silently
  // generated nothing while reporting success.
  app.post('/query-index-backfill', QueryIndexBackfillRoute, async (req) => {
    return backfillQueryIndex({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      reset: req.body.reset,
      limit: req.body.limit,
      log: req.log,
    });
  });

  // POST /temporal-annotate-backfill — resolve relative time phrases in stored
  // memories against each memory's own event date, and append the absolute date.
  //
  // At write time we hold both halves of the answer and discard the
  // combination. A stored memory reads:
  //
  //   content   "John: I've been playing for a month now, it's been tough but fun."
  //   validFrom 2022-03-27
  //
  // 2022-03-27 minus "a month" IS February 2022 — the gold answer to a question
  // we get wrong by naming the date stamped on a different memory. This pass
  // makes that explicit, which fixes RETRIEVAL (the turn gains a date, and it
  // never said "drums") and ANSWERING (no arithmetic left) at once.
  //
  // Run with dryRun first: it rewrites stored text.
  // POST /temporal-variant-backfill — index the DATE-RESOLVED form of each
  // memory as a separate retrieval key, without touching the memory itself.
  //
  // Supersedes /temporal-annotate-backfill, which rewrote `content` and was net
  // NEGATIVE: +42 across temporal / multi-hop / open-domain, -50 on single-hop,
  // because changing a memory's text shifts its vector for EVERY query and
  // "what car does Evan drive" does not care what "last night" resolved to.
  // Here the memory keeps its own text and vector, and the variant is consulted
  // only when the query itself carries a time expression.
  // POST /kg-fact-backfill — render each graph edge as a SENTENCE and embed it,
  // so the knowledge graph can be matched by MEANING rather than by string
  // overlap.
  //
  // The graph has never been semantically reachable: an edge is a triple with
  // no text and no embedding, so the only join between a question and the graph
  // was lexical overlap on dependency keys. Measured consequence — the KG fetch
  // arm recovered gold for 4 questions of 400 while a simulation predicted
  // 80.8%. The simulation measured whether KEYS overlapped; keys are words, and
  // "car" is not "prius".
  //
  // Run with dryRun first and READ the rendered sentences: a fact that reads as
  // nonsense will embed as nonsense.
  // POST /session-extract — extract facts from whole SESSIONS rather than one
  // turn at a time.
  //
  // Today's extraction receives a single memory's text and nothing else, so
  // "I've been playing for a month now" yields no subject, no object and no
  // referent, and the fact it implies is never formed. Measured: that turn
  // ingested bare produced 0 edges; with three preceding turns, 2.
  //
  // The session is both the coherent unit and the cheap one — 689 memories over
  // 19 sessions means 19 calls instead of 689, each seeing the conversation
  // instead of a fragment.
  //
  // Deriving the graph from spaCy triples was tried first and measured null
  // (23 -> 1,067 facts, retrieval net -4 at p=0.57): a parser can only surface
  // what is syntactically present, and the sentence above does not contain the
  // word "drums".
  //
  // dryRun returns what WOULD be extracted without writing. Use it: the last
  // several backfills here each shipped a defect that only reading the output
  // caught.
  // POST /session-extract-write — extract from sessions AND write the result
  // into the graph.
  //
  // Separate from /session-extract, which is read-only, because this replaces
  // graph content and the output should be read before it is trusted. Every
  // backfill in this codebase that skipped that step shipped a defect: animals
  // typed as people, shared descriptions naming speakers, edges built from
  // pronoun subjects.
  //
  // Edges are tagged metadata.source='session-llm', so they are separable from
  // the extraction path's and spaCy's, re-derivable when the prompt improves,
  // and removable with `reset` without touching either.
  app.post('/session-extract-write', SessionExtractWriteRoute, async (req) => {
    return writeSessionExtractions({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      sessionLimit: req.body.sessionLimit,
      sessionOffset: req.body.sessionOffset,
      memoryLimit: req.body.memoryLimit,
      reset: req.body.reset,
      log: req.log,
    });
  });

  app.post('/session-extract', SessionExtractRoute, async (req) => {
    const sessions = await loadSessions({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.memoryLimit,
    });
    const take = sessions.slice(0, req.body.sessionLimit ?? 3);
    const out = [];
    for (const s of take) {
      const r = await extractSession({
        turns: s.turns,
        sessionDate: s.sessionDate,
        log: req.log,
      });
      out.push({
        sessionDate: s.sessionDate,
        turns: s.turns.length,
        entities: r.entities,
        facts: r.facts,
      });
    }
    return {
      sessionsAvailable: sessions.length,
      sessionsProcessed: out.length,
      // Writing is a separate step, deliberately: this replaces graph content
      // and the output must be read before it is trusted.
      written: false,
      sessions: out,
    };
  });

  // POST /memory-axes-backfill — fill speaker + sessionKey on older memories.
  // Both are derived from data already on the row (the "Name:" prefix and
  // validFrom), so this needs no model and no network call.
  app.post('/memory-axes-backfill', MemoryAxesBackfillRoute, async (req) => {
    return backfillMemoryAxes({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
      offset: req.body.offset,
      dryRun: req.body.dryRun,
      log: req.log,
    });
  });

  app.post('/kg-fact-backfill', KgFactBackfillRoute, async (req) => {
    return backfillKgFactIndex({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
      offset: req.body.offset,
      dryRun: req.body.dryRun,
      log: req.log,
    });
  });

  app.post('/temporal-variant-backfill', TemporalVariantRoute, async (req) => {
    return backfillTemporalVariants({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
      offset: req.body.offset,
      dryRun: req.body.dryRun,
      log: req.log,
    });
  });

  app.post('/temporal-annotate-backfill', TemporalAnnotateRoute, async (req) => {
    return backfillTemporalAnnotations({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
      offset: req.body.offset,
      dryRun: req.body.dryRun,
      reset: req.body.reset,
      log: req.log,
    });
  });

  app.post('/dep-backfill', DepBackfillRoute, async (req) => {
    return backfillDepKeys({
      projectId: req.body.projectId ?? req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
      reset: req.body.reset,
      log: req.log,
    });
  });

  // POST /dep-kg-backfill — write spaCy dependency triples into the KG as
  // real memory_edge rows.
  //
  // Distinct from /dep-backfill, which fills the dep* COLUMNS. The columns make
  // the keys fast to match on the search hot path; they are invisible to
  // /graph/facets, graph traversal, the KG canvas and the memories list's
  // subject/predicate slicing, all of which read memory_edge. This is what puts
  // the predicates in the graph itself.
  //
  // Idempotent: selection is NOT EXISTS an edge for this memory tagged
  // metadata.source='spacy-dep', so the graph is its own ledger.
  app.post('/dep-kg-backfill', DepKgBackfillRoute, async (req) => {
    return backfillDepKgEdges({
      projectId: req.body.projectId ?? req.projectId,
      platformId: req.principal.platform.id,
      brainId: req.body.brainId,
      reset: req.body.reset,
      limit: req.body.limit,
      log: req.log,
    });
  });

  // POST /entity-canonicalisation-backfill — repair entities created before
  // `canonicaliseEntityName` ran on the write path.
  //
  // Ingest prefixes memory text with the conversation date, the extractor reads
  // that text, and each date became a SEPARATE entity: "John" existed as ~90
  // per-date nodes with no undated node at all. Merges the fragments and
  // retires name-less junk (22% of the QA catalogue).
  //
  // Idempotent and resumable — retired fragments are excluded from the scan, so
  // repeated passes converge rather than re-counting. Supports dryRun.
  app.post('/entity-canonicalisation-backfill', EntityCanonicalisationRoute, async (req) => {
    return backfillEntityCanonicalisation({
      projectId: req.body.projectId ?? req.projectId,
      platformId: req.principal.platform.id,
      limit: req.body.limit,
      dryRun: req.body.dryRun,
      log: req.log,
    });
  });

  // POST /reset-access-stats — restore the two ranking inputs that RETRIEVAL
  // ITSELF writes, so a corpus can be measured from a known state.
  //
  // computeMemoryScore reads `lastAccessedAt` (recency, weight 0.20) and
  // `accessCount` (Hebbian reinforcement, up to +25% multiplicative), and every
  // search bumps BOTH on the rows it returned. That is deliberate product
  // behaviour — used memories should strengthen — but it means searching
  // re-weights the corpus for every subsequent search.
  //
  // Measured consequence: two runs of the SAME question set over the SAME
  // corpus shared only ~26% of their retrieved memories, on questions whose
  // score did not even change. Benchmark memories had reached accessCount 122
  // against a fresh-corpus baseline of 0. Every paired A/B run before this
  // existed was comparing against a target its own predecessor had moved.
  //
  // Resetting makes `recency` fall back to `learnedAt`, which is fixed per
  // memory, so retrieval becomes reproducible. Scope it tightly: this is
  // destructive to real usage signal and must never run against a live tenant
  // by accident.
  app.post('/reset-access-stats', ResetAccessStatsRoute, async (req) => {
    return agentMemoryService(req.log).resetAccessStats({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      brainIds: req.body.brainIds,
      dryRun: req.body.dryRun,
    });
  });

  // POST /dep-key-stats/refresh — recompute per-key document frequencies.
  //
  // The IDF scoring path reads these; with no stats it silently falls back to
  // the hand-set class weights, which measured worse. So this is what makes the
  // better path available, not housekeeping. Run after a dep backfill and on a
  // cadence thereafter — df tolerates being minutes stale because it only
  // matters as a ratio against corpus size.
  app.post('/dep-key-stats/refresh', DepKeyStatsRoute, async (req) => {
    return refreshDepKeyStats({
      projectId: req.body.projectId ?? req.projectId,
      log: req.log,
    });
  });

  // POST /search — admin semantic search across all scopes
  // POST /bulk — import many memories in ONE request.
  //
  // Single writes measured 383ms p50 (~2.6/sec), which is ~22 hours for 100k
  // memories — and almost none of it is GPU time, it is per-request overhead
  // paid N times. This batches embeddings (the embed box already takes a list),
  // dep keys (the sidecar already exposes /parse_batch), and the INSERT.
  //
  // It also closes a real gap: dep keys are NOT written on create today, so a
  // freshly seeded brain has an inert KG until someone runs a backfill.
  app.post('/bulk', BulkImportRoute, async (req) => {
    return agentMemoryService(req.log).createBulk({
      platformId: req.principal.platform.id,
      projectId: req.body.projectId ?? req.projectId,
      items: req.body.items,
      extract: req.body.extract,
    });
  });

  app.post('/search', AdminSearchRoute, async (req) => {
    return agentMemoryService(req.log).search({
      projectId: req.body.projectId ?? req.projectId,
      platformId: req.principal.platform.id,
      // The admin console is subject to the same rule, deliberately. An
      // operator holds their user id and the project, so they see unrestricted
      // and project-tagged memories — not another person's individually
      // tagged ones. Today this changes nothing, because every existing row
      // has a NULL audience; it means the console does not quietly become the
      // way around the control the moment rows start carrying one.
      audience: readableAudiences({
        id: req.principal.id,
        type: req.principal.type,
        projectId: req.body.projectId ?? req.projectId,
      }),
      brainId: req.body.brainId,
      query: req.body.query,
      scope: req.body.scope as MemoryScope | undefined,
      status: req.body.status as MemoryStatus | undefined,
      locationId: req.body.locationId,
      asOf: req.body.asOf,
      limit: req.body.limit,
      offset: req.body.offset,
      queryVector: req.body.queryVector,
      depFilters: req.body.depFilters,
      speaker: req.body.speaker,
      sessionKey: req.body.sessionKey,
      skipTrivialQueries: req.body.skipTrivialQueries,
      rewrittenQuery: req.body.rewrittenQuery,
    });
  });

  // GET /:memoryId/feedback — list all feedback for a memory
  app.get('/:memoryId/feedback', AdminFeedbackListRoute, async (req) => {
    return agentMemoryService(req.log).listFeedback({
      memoryId: req.params.memoryId,
    });
  });

  // DELETE /:memoryId — admin delete any memory (soft delete via status change or hard delete)
  app.delete('/:memoryId', AdminDeleteRoute, async (req) => {
    await agentMemoryService(req.log).delete(req.params.memoryId, null);
    return {};
  });

  // DELETE /by-brain/:brainId — bulk-purge a brain's content (for a clean
  // re-seed). Scoped to (projectId, brainId). ?purgeGraph=true also drops the
  // project's knowledge graph so the structural builder rebuilds it clean.
  // ?workingMemoryOnly=true instead purges the project's UNTAGGED items
  // (brainId IS NULL) — clears pre-tagging cruft from a dedicated project.
  app.delete(
    '/by-brain/:brainId',
    {
      ...AdminWriteSecurity,
      schema: {
        ...AdminWriteSecurity.schema,
        params: Type.Object({ projectId: Type.String(), brainId: Type.String() }),
        querystring: Type.Object({
          purgeGraph: Type.Optional(Type.Boolean()),
          workingMemoryOnly: Type.Optional(Type.Boolean()),
        }),
      },
    },
    async (req) => {
      return agentMemoryService(req.log).deleteByBrain({
        projectId: req.projectId,
        brainId: req.params.brainId,
        purgeGraph: req.query.purgeGraph ?? false,
        workingMemoryOnly: req.query.workingMemoryOnly ?? false,
      });
    },
  );

  // POST /consolidate — manually run dedup + decay against this project's memories.
  // Until cron scheduling lands (TIER 3 wiring), this is the trigger for ops
  // and admins to compact the memory store on demand.
  // POST /llm-consolidate — deductive consolidation pass (LLM-driven).
  // Reads recent activity for a subject (or every subject if omitted),
  // batches with existing observations, and emits create/update/
  // supersede actions. Hindsight-style "what do we know about X".
  app.post('/llm-consolidate', LlmConsolidateRoute, async (req) => {
    await memoryQuotaService(req.log).chargeInference({
      platformId: req.principal.platform.id,
      op: InferenceOp.LLM_CONSOLIDATE,
      properties: { project_id: req.projectId },
    });
    return memoryConsolidatorService(req.log).consolidate({
      projectId: req.params.projectId,
      platformId: req.principal.platform.id,
      subject: req.body.subject,
      windowDays: req.body.windowDays,
    });
  });

  // POST /merge — the ONLY way to find out whether merge is safe to enable.
  //
  // Merge is the one lifecycle step that supersedes rows on a model's output,
  // so it ships gated off. That gate is only defensible if there is a way to
  // measure it first; without one, "we'll turn it on once we know" means never.
  //
  // DRY RUN BY DEFAULT. The dry run clusters the corpus and reports what it
  // WOULD merge without calling a model or writing anything, which answers the
  // question that actually gates the decision: how much of this corpus is
  // near-duplicate, and in clusters of what size.
  //
  // A real run additionally requires AP_MEMORY_MERGE_ENABLED, so this endpoint
  // cannot be used to route around the gate — there is one switch, and it is
  // the same one the nightly job reads.
  app.post('/merge', MergeRoute, async (req, reply) => {
    const platformId = req.principal.platform.id;
    const dryRun = req.body?.dryRun !== false;

    if (!dryRun && process.env.AP_MEMORY_MERGE_ENABLED !== 'true') {
      return reply.status(409).send({
        message:
          'Merge writes are disabled. Run with dryRun to measure cluster counts first, then set AP_MEMORY_MERGE_ENABLED=true to enable writes.',
      });
    }

    // Metered only on the write path — a dry run invokes no model.
    if (!dryRun) {
      await memoryQuotaService(req.log).chargeInference({
        platformId,
        op: InferenceOp.LLM_CONSOLIDATE,
        properties: { project_id: req.projectId },
      });
    }

    return memoryConsolidatorService(req.log).merge({
      projectId: req.projectId,
      platformId,
      threshold: req.body?.threshold,
      maxClusters: req.body?.maxClusters,
      maxClusterSize: req.body?.maxClusterSize,
      dryRun,
    });
  });

  app.post('/consolidate', ConsolidateRoute, async (req) => {
    const result = await memoryConsolidatorService(req.log).runAll({
      projectId: req.projectId,
      platformId: req.principal.platform.id,
    });
    return result;
  });

  // POST /induce-procedures — distil captured reasoning traces into candidate
  // PROCEDURES for review.
  //
  // The engine can cluster verified traces and induce a procedure from each
  // dense, consistent cluster, but nothing ever ran it: with no trigger, no
  // candidate was ever created, so the capture -> induce -> match loop stopped
  // dead after capture. This is that trigger, deliberately operator-initiated
  // rather than automatic — induction promotes into the review queue, and a
  // queue that fills itself on a timer stops getting read.
  //
  // Promoted candidates land status=PENDING, so they appear in GET /review at
  // top priority and cannot be served to a model as proven method until a
  // steward confirms them.
  app.post('/induce-procedures', InduceProceduresRoute, async (req) => {
    const platformId = req.principal.platform.id;
    const result = await memoryClient.induceProcedures(
      {
        platformId,
        projectId: req.projectId,
        brainId: req.body?.brainId,
        simThreshold: req.body?.simThreshold,
        minSupport: req.body?.minSupport,
        minConsistency: req.body?.minConsistency,
        maxSources: req.body?.maxSources,
        // Default false: a dry run shows what WOULD be created, which is the
        // sane first thing an operator does on a corpus they haven't induced
        // from before.
        promote: req.body?.promote ?? false,
      },
      { platformId, projectId: req.projectId }
    );
    return result;
  });

  // GET /procedure-packs — the starter library catalog.
  //
  // Served from the build rather than the database so the picker always
  // describes what THIS deployment can actually install; a catalog stored in
  // the DB drifts from the code that seeds it.
  app.get('/procedure-packs', ListProcedurePacksRoute, async () => {
    return {
      packs: PROCEDURE_PACKS.map((pack) => ({
        id: pack.id,
        name: pack.name,
        domain: pack.domain,
        description: pack.description,
        whyItFits: pack.whyItFits,
        procedureCount: pack.procedures.length,
        // The goals alone, so the picker can show what a pack contains without
        // shipping every step into the list response.
        goals: pack.procedures.map((p) => p.goal),
      })),
    };
  });

  // POST /procedure-packs/install — seed starter procedures into this project.
  //
  // Solves the reasoning layer's cold start: procedures are induced from
  // verified traces, so a new project opens to an empty library, agents
  // re-derive approaches, and no distinctive traces accumulate. Seeding breaks
  // that circle and — more usefully — gives a team something to EDIT, which is
  // a much easier act than authoring from a blank page.
  //
  // Everything lands PENDING. These are generic vendor runbooks describing how
  // the job is commonly done, not how it is done HERE: the namespace is wrong,
  // the tool is wrong, the approval step your org requires is missing. A
  // procedure is an instruction a model follows, so installing them
  // pre-confirmed would put a stranger's runbook into your agents' hands under
  // the authority of your own memory.
  //
  // Idempotent by goal: re-installing a pack does not duplicate what is already
  // there, so an operator can add a pack to a project that has some of it.
  app.post('/procedure-packs/install', InstallProcedurePacksRoute, async (req) => {
    const platformId = req.principal.platform.id;
    const projectId = req.projectId;
    const packs = resolvePacks(req.body.packIds);

    if (packs.length === 0) {
      return { installed: 0, skipped: 0, packs: [], unknownPackIds: req.body.packIds };
    }

    // One read of the project's existing procedure goals, so a re-install is a
    // no-op rather than a second copy. Compared on the normalised goal because
    // that is what a reviewer sees in the queue; a near-duplicate with a
    // reworded trigger is the engine's dedupe problem, not this route's.
    const existing = await agentMemoryService(req.log).list({
      platformId,
      projectId,
      type: MemoryItemType.PROCEDURE,
      limit: 1000,
    });
    const seen = new Set(
      existing
        .map((item) => {
          const meta = item.metadata as { goal?: string } | undefined;
          return meta?.goal?.trim().toLowerCase();
        })
        .filter((goal): goal is string => Boolean(goal))
    );

    let installed = 0;
    let skipped = 0;
    const perPack: { id: string, installed: number, skipped: number }[] = [];

    for (const pack of packs) {
      let packInstalled = 0;
      let packSkipped = 0;
      for (const procedure of pack.procedures) {
        if (seen.has(procedure.goal.trim().toLowerCase())) {
          packSkipped++;
          continue;
        }
        await agentMemoryService(req.log).create({
          projectId,
          platformId,
          request: {
            ...(req.body.brainId !== undefined ? { brainId: req.body.brainId } : {}),
            type: MemoryItemType.PROCEDURE,
            content: renderProcedureContent(procedure),
            category: PROCEDURE_LIBRARY_CATEGORY,
            scope: MemoryScope.PROJECT,
            importance: 6,
            // INFERRED + HIGH is what routes a row to the review queue. The
            // provenance is honest: a person wrote this, but not a person here.
            source: MemoryItemSource.INFERRED,
            impact: MemoryImpact.HIGH,
            metadata: {
              ...procedure,
              // Marks the row as seeded rather than induced, so a steward can
              // tell "we shipped you this" from "your team's work produced
              // this" — a distinction the review queue would otherwise lose.
              starterPack: pack.id,
              starterPackName: pack.name,
            },
          },
        });
        seen.add(procedure.goal.trim().toLowerCase());
        packInstalled++;
      }
      installed += packInstalled;
      skipped += packSkipped;
      perPack.push({ id: pack.id, installed: packInstalled, skipped: packSkipped });
    }

    return { installed, skipped, packs: perPack, unknownPackIds: [] };
  });

  // POST /learn-session — review a completed agent WORK session for method.
  //
  // The sibling of /induce-procedures, and the difference is where the evidence
  // comes from. Induction is CORPUS-grounded and retrospective: it clusters
  // many verified traces and generalises. This is SESSION-grounded and
  // immediate: it reads one work session that just finished, including the
  // corrections the user made during it, and asks what a future session on this
  // class of task should know.
  //
  // Corrections are the reason this cannot be recovered by induction later. "I
  // told you not to format it like that" is the highest-signal moment in a
  // session and it survives nowhere — not in the facts we extract, not in the
  // traces we cluster. By the time a corpus pass runs, the correction is gone
  // and only its (already-corrected) outcome remains.
  //
  // Dry by default. `persist=true` writes candidates as PENDING procedures and
  // failures that land at top priority in GET /review; they can never be served
  // to a model as method until a steward confirms them. Rejections are always
  // returned, never silently dropped — a capture policy that refuses everything
  // looks exactly like a model that proposed nothing.
  app.post('/learn-session', LearnSessionRoute, async (req) => {
    const platformId = req.principal.platform.id;
    const projectId = req.body.projectId ?? req.projectId;

    if (!sessionLearningEnabled()) {
      // Explicit over silent: an operator calling this and getting an empty
      // result should be told the feature is off, not left to conclude the
      // session held nothing worth learning.
      return {
        enabled: false,
        candidates: [],
        rejected: [],
        persisted: null,
      };
    }

    const learning = await extractSessionLearning({
      turns: req.body.turns,
      sessionKey: req.body.sessionKey,
      log: req.log,
    });

    const persisted = req.body.persist === true
      ? await persistSessionLearning({
          candidates: learning.candidates,
          projectId,
          platformId,
          brainId: req.body.brainId,
          sessionKey: req.body.sessionKey,
          log: req.log,
        })
      : null;

    return { enabled: true, ...learning, persisted };
  });

  // ─── Lifecycle: archive / restore / pin ──────────────────────────
  //
  // Nothing here deletes. Archiving sets a timestamp and every retrieval arm
  // skips the row; restoring clears it. The worst outcome of a mis-tuned sweep
  // is a memory that stops being retrieved until somebody restores it — which
  // is recoverable, and a delete is not.

  // POST /archive-sweep — retire memories no one has used. Dry by default.
  app.post('/archive-sweep', ArchiveSweepRoute, async (req) => {
    return agentMemoryService(req.log).archiveStale({
      platformId: req.principal.platform.id,
      projectId: req.body?.projectId ?? req.projectId,
      brainId: req.body?.brainId,
      // Default TRUE. The first thing anyone sensible does on a corpus they
      // have not swept before is ask what it WOULD touch, and the shape of
      // that answer is the whole decision.
      dryRun: req.body?.dryRun ?? true,
      limit: req.body?.limit,
    });
  });

  // POST /:memoryId/archive — archive or restore one memory explicitly.
  app.post('/:memoryId/archive', SetArchivedRoute, async (req) => {
    return agentMemoryService(req.log).setArchived({
      id: req.params.memoryId,
      platformId: req.principal.platform.id,
      archived: req.body.archived,
    });
  });

  // POST /:memoryId/pin — exempt a memory from AUTOMATED archival.
  //
  // For the memory that matters precisely because it is rarely needed: a
  // compliance rule, an incident post-mortem, the procedure for a quarterly
  // task. Usage counts are exactly the wrong signal for those, and without an
  // exemption the sweep comes for them first.
  app.post('/:memoryId/pin', SetPinnedRoute, async (req) => {
    return agentMemoryService(req.log).setPinned({
      id: req.params.memoryId,
      platformId: req.principal.platform.id,
      pinned: req.body.pinned,
    });
  });

  // ─── Human-in-the-loop consolidation review queue (#122) ─────────
  //
  // The engine's flag-duplicates pass records near-duplicate PAIRS here with a
  // domain-aware verdict; an admin reviews and approves/rejects. Approving
  // applies the merge immediately (supersede loser -> survivor). This is the
  // safe alternative to auto-dedup, which the 449k SEC-brain dry-run proved
  // would destroy distinct-but-similar facts.

  // GET /consolidation/candidates — list flagged near-duplicate pairs to review
  app.get('/consolidation/candidates', ConsolidationListRoute, async (req) => {
    return consolidationCandidateService(req.log).list({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      status: req.query.status,
      limit: req.query.limit,
      offset: req.query.offset,
    });
  });

  // POST /consolidation/candidates/approve — approve + apply (supersede) pairs
  app.post('/consolidation/candidates/approve', ConsolidationDecideRoute, async (req) => {
    return consolidationCandidateService(req.log).approve({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      ids: req.body.ids,
      userId: req.principal.id,
    });
  });

  // POST /consolidation/candidates/reject — reject pairs (record decision only)
  app.post('/consolidation/candidates/reject', ConsolidationDecideRoute, async (req) => {
    return consolidationCandidateService(req.log).reject({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      ids: req.body.ids,
      userId: req.principal.id,
    });
  });

  // ─── Knowledge Graph (Phase C) ──────────────────────────────────
  //
  // Admin-only entity + edge CRUD plus traversal. Built on top of main's
  // bi-temporal columns (validFrom/validTo) and audit infra.

  // GET /entities — list entities filtered by type / scope / name search
  app.get('/entities', ListEntitiesRoute, async (req) => {
    return memoryGraphService(req.log).listEntities({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      type: req.query.type as MemoryEntityType | undefined,
      scope: req.query.scope as MemoryScope | undefined,
      search: req.query.search,
      includeRetired: req.query.includeRetired,
      limit: req.query.limit,
      offset: req.query.offset,
    });
  });

  // POST /entities — admin create an entity (manual annotation)
  app.post('/entities', CreateEntityRoute, async (req) => {
    return memoryGraphService(req.log).createEntity({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      ...req.body,
    });
  });

  // GET /entities/:entityId — single entity + 1-hop outgoing edges
  app.get('/entities/:entityId', GetEntityRoute, async (req) => {
    const entity = await memoryGraphService(req.log).getEntity({
      id: req.params.entityId,
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
    if (!entity) {
      return { entity: null, edges: [] };
    }
    const edges = await memoryGraphService(req.log).traverseGraph({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      entityId: req.params.entityId,
      hops: 1,
      asOf: req.query.asOf,
      includeLiterals: req.query.includeLiterals,
    });
    return { entity, edges };
  });

  // GET /entities/:entityId/onboarding-context — assemble an onboarding
  // briefing for a person entity by inheriting memory along their org chain
  // (member_of / part_of). WS2: a new hire's agent is briefed at session
  // start without the user explaining the company/team.
  app.get(
    '/entities/:entityId/onboarding-context',
    OnboardingContextRoute,
    async (req) => {
      return agentMemoryService(req.log).assembleOnboardingContext({
        platformId: req.principal.platform.id,
        projectId: req.projectId,
        userEntityId: req.params.entityId,
        locationId: req.query.locationId,
        chatbotId: req.query.chatbotId,
        chatIdentityId: req.query.chatIdentityId,
        limit: req.query.limit,
        tokenBudget: req.query.tokenBudget,
        actor: req.principal.id,
      });
    }
  );

  // POST /entities/:entityId/retire — retire an entity bi-temporally
  app.post('/entities/:entityId/retire', RetireEntityRoute, async (req) => {
    return memoryGraphService(req.log).retireEntity({
      id: req.params.entityId,
      platformId: req.principal.platform.id,
      at: req.body.at ? new Date(req.body.at) : undefined,
    });
  });

  // POST /edges — admin create an edge (manual annotation)
  //
  // Stamped MANUAL: a human asserting a relationship in the console is the
  // highest-trust thing in the graph, and it must not be readable back as an
  // extraction guess. See MemoryEdgeAssertionSource.
  app.post('/edges', CreateEdgeRoute, async (req) => {
    const edge = await memoryGraphService(req.log).createEdge({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      ...req.body,
      provenance: {
        source: MemoryEdgeAssertionSource.MANUAL,
        actorId: req.principal.id,
        actorType: req.principal.type,
        assertedAt: new Date().toISOString(),
        reason: req.body.reason,
      },
    });
    memoryAuditService(req.log).record({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      actor: req.principal.id,
      eventType: 'graph_edge_create',
      resultCount: 1,
      metadata: {
        edgeId: edge.id,
        subjectId: edge.subjectId,
        predicate: edge.predicate,
        objectId: edge.objectId,
        objectLiteral: edge.objectLiteral,
        reason: req.body.reason ?? null,
      },
    });
    return edge;
  });

  // POST /edges/:edgeId/revise — replace one assertion with another.
  //
  // NOT a PATCH, deliberately. The graph is bi-temporal, so editing a
  // relationship is retire-then-assert: the old row keeps its validity window
  // and a new row carries the corrected claim, which is what lets a reader ask
  // what the graph believed last month. A destructive update would throw that
  // away — the history IS the product here.
  app.post('/edges/:edgeId/revise', ReviseEdgeRoute, async (req) => {
    const result = await memoryGraphService(req.log).reviseEdge({
      id: req.params.edgeId,
      platformId: req.principal.platform.id,
      actorId: req.principal.id,
      actorType: req.principal.type,
      ...req.body,
    });
    memoryAuditService(req.log).record({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      actor: req.principal.id,
      eventType: 'graph_edge_revise',
      resultCount: 1,
      metadata: {
        retiredEdgeId: result.retired.id,
        createdEdgeId: result.created.id,
        kind: req.body.kind ?? MemoryEdgeRetirementKind.CHANGE,
        from: {
          predicate: result.retired.predicate,
          objectId: result.retired.objectId,
          objectLiteral: result.retired.objectLiteral,
        },
        to: {
          predicate: result.created.predicate,
          objectId: result.created.objectId,
          objectLiteral: result.created.objectLiteral,
        },
        reason: req.body.reason ?? null,
      },
    });
    return result;
  });

  // GET /edges/:edgeId/history — the whole supersession chain this edge is in.
  app.get('/edges/:edgeId/history', EdgeHistoryRoute, async (req) => {
    return memoryGraphService(req.log).getEdgeHistory({
      id: req.params.edgeId,
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
  });

  // POST /edges/:edgeId/retire — retire an edge bi-temporally
  app.post('/edges/:edgeId/retire', RetireEdgeRoute, async (req) => {
    const edge = await memoryGraphService(req.log).retireEdge({
      id: req.params.edgeId,
      platformId: req.principal.platform.id,
      at: req.body.at ? new Date(req.body.at) : undefined,
      kind: req.body.kind,
      actorId: req.principal.id,
      reason: req.body.reason,
    });
    memoryAuditService(req.log).record({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      actor: req.principal.id,
      eventType: 'graph_edge_retire',
      resultCount: 1,
      metadata: {
        edgeId: edge.id,
        kind: req.body.kind ?? MemoryEdgeRetirementKind.CHANGE,
        predicate: edge.predicate,
        reason: req.body.reason ?? null,
      },
    });
    return edge;
  });

  // GET /graph/predicates — the predicate vocabulary already in the graph, so
  // the editor offers `works_at` instead of letting someone coin `works_for`
  // next to it. Split by object kind because "this predicate is 96% literal"
  // is exactly the signal that its objects should have been entities.
  app.get('/graph/predicates', GraphPredicatesRoute, async (req) => {
    return memoryGraphService(req.log).listPredicates({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      limit: req.query.limit,
    });
  });

  // GET /graph/edges — bulk-load every currently-valid edge for the canvas.
  // The traverse endpoint requires a seed entity; this one returns the full
  // edge set so the admin "Knowledge Graph" canvas can paint connections at
  // first render instead of waiting for a selection.
  app.get('/graph/edges', ListEdgesRoute, async (req) => {
    return memoryGraphService(req.log).listAllEdges({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      asOf: req.query.asOf,
      limit: req.query.limit,
      includeLiterals: req.query.includeLiterals,
      predicates: req.query.predicates,
    });
  });

  // POST /graph/traverse — multi-hop traversal (1-3 hops)
  app.post('/graph/traverse', TraverseRoute, async (req) => {
    return memoryGraphService(req.log).traverseGraph({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      entityId: req.body.entityId,
      hops: req.body.hops,
      predicates: req.body.predicates,
      asOf: req.body.asOf,
      includeLiterals: req.body.includeLiterals,
    });
  });

  // GET /graph/stats — entity/edge counts + extraction state
  // GET /graph/facets — subject + predicate breakdown for the memories list.
  // A GROUP BY over existing KG edges; adds no extraction cost.
  app.get('/graph/facets', GraphFacetsRoute, async (req) => {
    return memoryGraphService(req.log).getMemoryFacets({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      limit: req.query.limit,
    });
  });

  app.get('/graph/stats', GraphStatsRoute, async (req) => {
    const stats = await memoryGraphService(req.log).getGraphStats({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
    });
    const platformEnabled = isMemoryExtractionEnabled();
    const projectEnabled = await isMemoryExtractionEnabledForProject(
      req.projectId
    );
    return {
      ...stats,
      extraction: { platformEnabled, projectEnabled },
    };
  });

  // POST /graph/extraction/toggle — per-project opt-out / opt-in
  app.post('/graph/extraction/toggle', ExtractionToggleRoute, async (req) => {
    await setProjectExtractionDisabled(req.projectId, !req.body.enabled);
    return {
      projectId: req.projectId,
      extractionEnabledForProject: await isMemoryExtractionEnabledForProject(
        req.projectId
      ),
      platformEnabled: isMemoryExtractionEnabled(),
    };
  });

  // POST /graph/backfill — extract entities + edges from existing memories
  // that don't yet have any graph rows sourced from them. Batched at
  // `limit` (default 50, max 200) so each call stays inside the LB timeout
  // window. Returns counts + `remaining` so the UI can loop until done.
  app.post('/graph/backfill', BackfillRoute, async (req) => {
    return memoryGraphService(req.log).backfillExtraction({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      limit: req.body.limit,
      dryRun: req.body.dryRun,
      reset: req.body.reset,
    });
  });

  // POST /graph/backfill-structural — build the STRUCTURAL graph (deterministic,
  // NO LLM, idempotent) for structured items that don't yet have a source edge.
  // Not gated by extraction flags. `?brainId=` scopes to one brain. Batched
  // (returns `remaining`) so the caller loops until 0. For brains seeded before
  // the write-path built the graph.
  app.post('/graph/backfill-structural', BackfillStructuralRoute, async (req) => {
    return agentMemoryService(req.log).backfillStructuralGraph({
      platformId: req.principal.platform.id,
      projectId: req.projectId,
      brainId: req.body.brainId,
      limit: req.body.limit,
    });
  });

  // POST /embeddings/backfill — vectorize memory items that have no
  // embedding yet (catch-up work-list). Backed by the engine Backfill RPC;
  // call repeatedly until embedded=0 to drain a large corpus.
  app.post('/embeddings/backfill', EmbeddingBackfillRoute, async (req) => {
    const platformId = req.principal.platform.id;
    // Per-ITEM: a 10,000-item backfill must not cost the same as a 10-item one.
    await memoryQuotaService(req.log).chargeInference({
      platformId,
      op: InferenceOp.EMBED_PER_ITEM,
      quantity: req.body.batch ?? 1,
      properties: { project_id: req.projectId },
    });
    const r = await memoryClient.backfill(
      { batch: req.body.batch, platformId, projectId: req.projectId },
      { platformId, projectId: req.projectId }
    );
    return { embedded: r.embedded };
  });

  // POST /dedup — semantic dedup: collapse near-duplicate memories
  // (cosine >= threshold), keep the strongest, supersede the rest. Backed
  // by the engine Consolidate RPC. Distinct from /consolidate (TS decay).
  app.post('/dedup', VectorDedupRoute, async (req) => {
    const platformId = req.principal.platform.id;
    await memoryQuotaService(req.log).chargeInference({
      platformId,
      op: InferenceOp.DEDUP,
      properties: { project_id: req.projectId },
    });
    // Fill omitted knobs from the project's saved dedup defaults.
    const settings = await memorySettingsService.get(req.projectId);
    const r = await memoryClient.consolidate(
      {
        threshold: req.body.threshold ?? settings.consolidate?.threshold,
        scanLimit: req.body.scanLimit ?? settings.consolidate?.scanLimit,
        platformId,
        projectId: req.projectId,
      },
      { platformId, projectId: req.projectId }
    );
    return { scanned: r.scanned, groups: r.groups, superseded: r.superseded };
  });

  // POST /reflect — reflection / insight synthesis: review a subject's
  // recent confirmed memories and synthesize higher-order "insight" memories
  // (kind=insight) with provenance. Backed by the engine Reflect RPC.
  app.post('/reflect', ReflectRoute, async (req) => {
    const platformId = req.principal.platform.id;
    await memoryQuotaService(req.log).chargeInference({
      platformId,
      op: InferenceOp.REFLECT,
      properties: { project_id: req.projectId },
    });
    const r = await memoryClient.reflect(
      {
        userId: req.body.userId,
        maxSources: req.body.maxSources,
        maxInsights: req.body.maxInsights,
        dryRun: req.body.dryRun ?? false,
        platformId,
        projectId: req.projectId,
      },
      { platformId, projectId: req.projectId }
    );
    return {
      insights: r.insights,
      sourcesConsidered: r.sourcesConsidered,
      dryRun: r.dryRun,
    };
  });

  // POST /prefetch-related — predictive (spreading-activation) prefetch:
  // given the memories a session is using, return the memories linked to the
  // same graph entities, ranked by association. Backed by PrefetchRelated.
  app.post('/prefetch-related', PrefetchRelatedRoute, async (req) => {
    const platformId = req.principal.platform.id;
    await memoryQuotaService(req.log).chargeInference({
      platformId,
      op: InferenceOp.PREFETCH_RELATED,
      properties: { project_id: req.projectId },
    });
    const r = await memoryClient.prefetchRelated(
      {
        seedMemoryIds: req.body.seedMemoryIds,
        limit: req.body.limit,
        platformId,
        projectId: req.projectId,
      },
      { platformId, projectId: req.projectId }
    );
    return r.items;
  });

  // GET /retrieval-weights — the project's current retrieval weight blend,
  // for the fine-tuning UI sliders. Falls back to the engine's fixed prior
  // when the project has never been tuned.
  app.get('/retrieval-weights', GetRetrievalWeightsRoute, async (req) => {
    const platformId = req.principal.platform.id;
    return memoryClient.getRetrievalWeights(
      { platformId, projectId: req.projectId },
      { platformId, projectId: req.projectId }
    );
  });

  // PUT /retrieval-weights — save the project's retrieval weight blend
  // (normalized server-side; applies to the next search). Gated on
  // memory.tuning, same as PUT /v1/projects/:id/memory-settings — reading the
  // blend is free, persisting an override is the paid part.
  app.put('/retrieval-weights', SetRetrievalWeightsRoute, async (req) => {
    const platformId = req.principal.platform.id;
    await memoryQuotaService(req.log).assertEntitled(
      platformId,
      MemoryFeature.TUNING
    );
    return memoryClient.setRetrievalWeights(
      {
        platformId,
        projectId: req.projectId,
        keyword: req.body.keyword,
        semantic: req.body.semantic,
        recency: req.body.recency,
        confidence: req.body.confidence,
        importance: req.body.importance,
      },
      { platformId, projectId: req.projectId }
    );
  });

  // GET /precedence — the project's memory precedence policy (which memory
  // wins when two disagree). Falls back to the default ladder when unset;
  // read-tier, like the other retrieval config.
  app.get('/precedence', GetPrecedenceRoute, async (req) => {
    const settings = await memorySettingsService.get(req.projectId);
    return settings.precedence ?? DEFAULT_PRECEDENCE_POLICY;
  });

  // PUT /precedence — save the project's precedence policy. Steward-only
  // (MANAGE_MEMORY_POLICY): this decides which memory the LLM trusts when
  // sources disagree, so it sits with the other policy controls.
  app.put('/precedence', SetPrecedenceRoute, async (req) => {
    const merged = await memorySettingsService.set(req.projectId, {
      precedence: req.body,
    });
    return merged.precedence ?? DEFAULT_PRECEDENCE_POLICY;
  });
};

// ─── Route schemas ───────────────────────────────────────────────────

const RetrievalWeightsBody = Type.Object({
  keyword: Type.Number({ minimum: 0 }),
  semantic: Type.Number({ minimum: 0 }),
  recency: Type.Number({ minimum: 0 }),
  confidence: Type.Number({ minimum: 0 }),
  importance: Type.Number({ minimum: 0 }),
});

const AdminReadSecurity = {
  config: {
    security: securityAccess.project(
      [PrincipalType.USER, PrincipalType.SERVICE],
      Permission.READ_MEMORY, // Read-only (Memory Viewer) tier
      { type: ProjectResourceType.PARAM }
    ),
  },
  schema: {
    tags: ['admin-memory'],
    params: Type.Object({ projectId: ApId }),
    security: [SERVICE_KEY_SECURITY_OPENAPI],
  },
};

const AdminWriteSecurity = {
  config: {
    security: securityAccess.project(
      [PrincipalType.USER, PrincipalType.SERVICE],
      Permission.WRITE_MEMORY,
      { type: ProjectResourceType.PARAM }
    ),
  },
  schema: {
    tags: ['admin-memory'],
    params: Type.Object({ projectId: ApId }),
    security: [SERVICE_KEY_SECURITY_OPENAPI],
  },
};

// Steward tier: adjudication (confirm/reject/promote), consolidation/dedup/
// reflection, and precedence + retrieval-weight policy. See MANAGE_MEMORY_POLICY.
/** Marks a memory as seeded from the starter library rather than induced. */
const PROCEDURE_LIBRARY_CATEGORY = 'starter-library';

const AdminStewardSecurity = {
  config: {
    security: securityAccess.project(
      [PrincipalType.USER, PrincipalType.SERVICE],
      Permission.MANAGE_MEMORY_POLICY,
      { type: ProjectResourceType.PARAM }
    ),
  },
  schema: {
    tags: ['admin-memory'],
    params: Type.Object({ projectId: ApId }),
    security: [SERVICE_KEY_SECURITY_OPENAPI],
  },
};

const GetRetrievalWeightsRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'Get the project retrieval weight blend (fine-tuning)',
  },
};

const SetRetrievalWeightsRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description: 'Save the project retrieval weight blend (fine-tuning)',
    body: RetrievalWeightsBody,
  },
};

const GetPrecedenceRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Get the project memory precedence policy (which memory wins when two disagree)',
  },
};

const SetPrecedenceRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description: 'Save the project memory precedence policy (steward)',
    body: MemoryPrecedencePolicy,
  },
};

const EmbeddingBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Generate embeddings for memory items that lack one (catch-up vectorization). Call repeatedly until embedded=0 to drain a large corpus.',
    body: Type.Object({
      batch: Type.Optional(Type.Number({ minimum: 1, maximum: 10000 })),
    }),
  },
};

const VectorDedupRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Semantic dedup: collapse near-duplicate memories (cosine >= threshold), keep the strongest, supersede the rest. Distinct from /consolidate (decay).',
    body: Type.Object({
      threshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
      scanLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 10000 })),
    }),
  },
};

const ReflectRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Reflection / insight synthesis: synthesize higher-order "insight" memories (kind=insight) from a subject\'s recent confirmed memories, with provenance. Pass dryRun to preview without persisting.',
    body: Type.Object({
      userId: Type.Optional(Type.String()),
      maxSources: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
      maxInsights: Type.Optional(Type.Number({ minimum: 1, maximum: 20 })),
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const PrefetchRelatedRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Predictive (spreading-activation) prefetch: given seed memory ids, return the memories linked to the same graph entities, ranked by shared-entity association.',
    body: Type.Object({
      seedMemoryIds: Type.Array(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    }),
  },
};

const AdminListRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'List all memories in the project (admin view)',
    querystring: Type.Object({
      type: Type.Optional(Type.String()),
      scope: Type.Optional(Type.String()),
      status: Type.Optional(Type.String()),
      chatbotId: Type.Optional(Type.String()),
      chatIdentityId: Type.Optional(Type.String()),
      locationId: Type.Optional(Type.String()),
      // Brain division: filter to one brain, or only untagged working memory.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      workingMemoryOnly: Type.Optional(Type.Boolean()),
      // KG facets (see GET /graph/facets): narrow to memories carrying an edge
      // with this subject entity and/or this predicate.
      subjectId: Type.Optional(Type.String()),
      predicate: Type.Optional(Type.String()),
      // ISO-8601 timestamp; when set, the list is filtered to the
      // bi-temporal slice valid at that point in time (learnedAt
      // <= asOf AND validFrom <= asOf AND (validTo IS NULL OR
      // validTo > asOf)). Used by the time-travel UI.
      asOf: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
      offset: Type.Optional(Type.Number({ minimum: 0 })),
    }),
  },
};

const PlatformMemoryListRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'List platform-level memories shared across all projects',
    querystring: Type.Object({
      status: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
      offset: Type.Optional(Type.Number({ minimum: 0 })),
    }),
  },
};

const ReviewQueueRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'List memories pending review (pending or flagged)',
    querystring: Type.Object({
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
      offset: Type.Optional(Type.Number({ minimum: 0 })),
    }),
  },
};

const StatsRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'Get memory statistics for admin dashboard',
  },
};

const InsightsRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Per-subject Insights (recently active / going quiet / high importance) aggregated over the full memory corpus. Subject-kind-agnostic.',
  },
};

const AdminCreateRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Create a memory item (admin — any scope)',
    body: CreateMemoryItemRequest,
  },
};

const AdminGetRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'Fetch a single memory item by id (admin)',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
  },
};

const AdminUpdateRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Update a memory item (admin)',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
    body: UpdateMemoryItemRequest,
  },
};

const AdminConfirmRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description: 'Confirm or reject a pending memory (admin)',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
    body: ConfirmMemoryRequest,
  },
};

const PromoteRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description: 'Promote or demote a memory to a different scope',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
    body: PromoteMemoryRequest,
  },
};

const QueryIndexBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Generate and index the questions each memory answers (doc2query; idempotent, resumable)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      // Scope a run to ONE brain. The intended first use is exactly this:
      // generate for a single conversation and measure the arm against real
      // competition before paying to generate for a whole corpus. The probe
      // that motivated the feature generated questions for GOLD memories only,
      // so it measures the upside and is blind to the noise every OTHER
      // memory's questions add.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      // Bounded per call: each memory costs an LLM round trip, so a corpus is
      // paged rather than held in one request. The caller loops until `done`.
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
      // Delete existing rows first. Required after a PROMPT or MODEL change —
      // the index is its own ledger, so populated rows look done even when
      // their questions came from superseded instructions.
      reset: Type.Optional(Type.Boolean()),
    }),
  },
};

const SessionExtractWriteRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Extract facts from sessions and write them into the graph (tagged session-llm)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      brainId: Type.String({ maxLength: BRAIN_ID_MAX_LENGTH }),
      // One LLM call per session, so this is the cost dial. A brain of 689
      // memories is 31 sessions.
      sessionLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
      // Index of the first session to process. Required for any real corpus:
      // 31 sessions in one request exceeded the ingress timeout and returned
      // 502 with the work half-done, and sessionLimit alone always takes the
      // FIRST n, so a retry duplicates. The response returns nextSessionOffset.
      sessionOffset: Type.Optional(Type.Number({ minimum: 0 })),
      memoryLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 5000 })),
      // Remove this writer's prior edges for the brain first. Required after a
      // prompt change: without it the graph keeps facts derived by superseded
      // instructions, which is how the dependency-derived edges stayed wrong
      // through every re-run until a reset was added.
      reset: Type.Optional(Type.Boolean()),
    }),
  },
};

const SessionExtractRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Extract facts from whole sessions using conversational context (dry run: returns without writing)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      brainId: Type.String({ maxLength: BRAIN_ID_MAX_LENGTH }),
      // How many sessions to process. Each is one LLM call over a whole
      // conversation, so this is the cost dial.
      sessionLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
      // Upper bound on memories loaded before grouping into sessions.
      memoryLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 5000 })),
    }),
  },
};

const MemoryAxesBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Populate speaker and sessionKey on memories written before those axes existed',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 5000 })),
      // The caller MUST advance this. A memory with no "Name:" prefix
      // legitimately has no speaker and stays NULL, so a "WHERE speaker IS
      // NULL" loop can never exclude it and re-reads the same prefix forever.
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const KgFactBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Render graph edges as sentences and embed them so the KG is semantically searchable',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
      // The caller MUST advance this. Edges that render to nothing usable are
      // never indexed and so cannot be excluded by an "already indexed" check;
      // an unpaged caller re-reads the same prefix forever.
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const TemporalVariantRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Index the date-resolved form of each memory as a separate retrieval key (idempotent, resumable)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
      // The caller MUST advance this. Most memories contain no relative phrase
      // and so never gain a variant, which means the "already has one" check
      // cannot exclude them — an unpaged caller re-reads the same prefix
      // forever. That cost 299 wasted pages on the content-rewriting version.
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const TemporalAnnotateRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Resolve relative time phrases in stored memories against their own event date (idempotent, resumable)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      // Scope to ONE brain. This pass REWRITES stored text, so a bad run should
      // be confined to a single conversation rather than a platform.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
      // Row offset, and the caller MUST advance it. The "already annotated"
      // filter cannot exclude a row that never gets annotated — a memory with
      // no relative phrase, or one Duckling declines to resolve — so an unpaged
      // caller re-reads the same prefix forever. The response returns
      // `nextOffset`; pass it back.
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      // Report what WOULD change, with before/after samples, and write nothing.
      // Run this first.
      dryRun: Type.Optional(Type.Boolean()),
      // Strip existing annotations before re-deriving. REQUIRED after a
      // resolver change: the annotation is its own ledger, so a corpus written
      // by a buggy resolver is skipped and stays wrong forever without this.
      reset: Type.Optional(Type.Boolean()),
    }),
  },
};

const DepBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Populate dependency-key columns for memories that lack them (idempotent, resumable)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      // Scope BOTH the reset and the sweep to one brain. Without it `reset`
      // is a project-wide destructive UPDATE that NULLs the dependency columns
      // on every memory in the project (182k rows here), each of which must
      // then be re-parsed before the KG boost, the fetch arm and the
      // dep-derived graph work again. Repairing one conversation should not
      // require rebuilding a corpus.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      // Bounded per call so a corpus of millions is paged rather than held in
      // one request; the caller loops until `done`.
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50_000 })),
      // Clear the columns first so every memory is re-parsed. Required after a
      // PARSER change: the columns are their own ledger, so populated rows look
      // done even when their keys were computed by superseded rules.
      reset: Type.Optional(Type.Boolean()),
    }),
  },
};

const DepKgBackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Write spaCy dependency triples into the KG as memory_edge rows (idempotent, resumable)',
    body: Type.Object({
      // Scope the sweep to one brain. Without it the scan walks the whole
      // project in created DESC order, so on a 182k-memory project a given
      // brain may not be reached for hours — long enough that measuring the
      // result on that brain is impractical.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      // Delete this writer's edges before re-deriving. Required after the
      // dependency keys change: the NOT EXISTS ledger means a memory that
      // already has spacy-dep edges is skipped forever, so keys derived
      // without a speaker stay in the graph as "you win win" regardless of
      // how many times the backfill is re-run.
      reset: Type.Optional(Type.Boolean()),
      projectId: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50_000 })),
    }),
  },
};

const EntityCanonicalisationRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Merge date-prefixed entity fragments onto one canonical subject and retire name-less junk entities (idempotent, resumable, supports dryRun)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50_000 })),
      // Report what WOULD change without writing. Worth having on an operation
      // that rewrites tenant entity identity.
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const ResetAccessStatsRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Reset lastAccessedAt/accessCount so a corpus can be benchmarked from a known state (destroys usage signal — benchmark use only)',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      // Required in practice for safety: without it this clears usage signal
      // for an ENTIRE project. The service refuses an unscoped non-dryRun call.
      brainIds: Type.Optional(Type.Array(Type.String())),
      dryRun: Type.Optional(Type.Boolean()),
    }),
  },
};

const DepKeyStatsRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Recompute per-key document frequencies used by IDF scoring',
    body: Type.Object({ projectId: Type.Optional(Type.String()) }),
  },
};

const BulkImportRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Bulk-import memories. Batches embeddings, dep-key parsing and the INSERT. '
      + '`extract` defaults to FALSE: graph extraction is fire-and-forget per item, '
      + 'so enabling it on a large import spawns one background LLM call per memory.',
    body: Type.Object({
      projectId: Type.Optional(Type.String()),
      // Bounded so one request cannot pin a connection or blow the embed
      // batch. Callers page; 500 is ~1 embed round trip and one INSERT.
      items: Type.Array(
        Type.Object({
          content: Type.String({ minLength: 1 }),
          type: Type.Optional(Type.String()),
          scope: Type.Optional(Type.String()),
          brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
          category: Type.Optional(Type.String()),
          importance: Type.Optional(Type.Number({ minimum: 1, maximum: 10 })),
          source: Type.Optional(Type.String()),
          metadata: Type.Optional(Type.Any()),
          occurredAt: Type.Optional(Type.String()),
          chatIdentityId: Type.Optional(Type.String()),
        }),
        { minItems: 1, maxItems: 500 },
      ),
      // OFF by default, deliberately — see the route comment.
      extract: Type.Optional(Type.Boolean({ default: false })),
    }),
  },
};

const AdminSearchRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'Semantic search across all memory scopes (admin)',
    body: Type.Object({
      query: Type.String({ minLength: 1 }),
      projectId: Type.Optional(Type.String()),
      // Restrict the search to ONE brain. The service has always supported
      // this and enforces it strictly (`= $n`, never `IS NULL OR ...`) so a
      // brain consumer cannot read the owner's untagged working memory — but
      // the admin route never accepted the parameter, so brain-scoped search
      // was unreachable here. Measured consequence: a search against a brain
      // containing nothing returned ten rows from the wider project.
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      scope: Type.Optional(Type.String()),
      status: Type.Optional(Type.String()),
      locationId: Type.Optional(Type.String()),
      // ISO-8601 timestamp for time-travel queries. When set,
      // search expands to include SUPERSEDED memories that were
      // valid at that point in time.
      asOf: Type.Optional(Type.String()),
      // Ceiling raised from 50 so a caller can ask for a bigger page; the
      // service clamps to the project's own maxLimit and defaults to 50 when
      // omitted. The old hard cap made the accuracy-vs-k curve unmeasurable
      // above the default, which is the curve the cost story rests on.
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
      // Page through ranked hits. Results are scored after retrieval, so a
      // large offset widens the candidate pool rather than pushing OFFSET into
      // the SQL — deep paging over search is intentionally not free.
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      // Return an empty page immediately for a query with no semantic signal
      // ("ok", "thanks", a slash command), before the query embedding and the
      // cross-encoder run. For AUTOMATIC recall only — a memory-provider
      // prefetch sets it, an explicit search tool call must not. See
      // `isTrivialPrompt`.
      skipTrivialQueries: Type.Optional(Type.Boolean()),
      // A model-written restatement of `query` as an explicit question about
      // the user's stored context. Embedded IN PLACE OF `query` for the dense
      // arm only; `query` still drives BM25, the dep keys and the date window.
      // Re-validated server-side and discarded on any doubt.
      rewrittenQuery: Type.Optional(Type.String({ maxLength: MAX_REWRITE_CHARS })),
      // Search by a caller-supplied embedding instead of embedding `query`.
      //
      // `query` is still REQUIRED and still does its other jobs — BM25,
      // dependency keys, the date window — so the caller sends the real
      // question here and a derived vector alongside it.
      //
      // For query rewriting (HyDE): generate several hypothetical memories,
      // average their embeddings, send that. Measured on the questions whose
      // gold retrieval never reaches — three hypotheses reach 50 of 88 versus
      // 37 for one, gaining 13 and losing 0 — but fusing their result LISTS
      // with RRF wrecked the ordering (top-10 27 -> 21). Averaging vectors
      // keeps one clean ranking, and an averaged embedding cannot be expressed
      // as a query string.
      //
      // Length-pinned because the value is interpolated into SQL as a vector
      // literal; the service re-validates and falls back to embedding the text
      // rather than erroring.
      queryVector: Type.Optional(Type.Array(Type.Number(), {
        minItems: MEMORY_EMBEDDING_DIM,
        maxItems: MEMORY_EMBEDDING_DIM,
      })),
      // Structured filters over the dependency keys spaCy writes on every
      // memory. Until now nothing could reach them: search accepted
      // query/scope/status/brainId and nothing else, so "memories where the
      // subject is John and the verb is play" was not an expressible query and
      // everything had to be answered by embedding similarity.
      //
      // OR within a filter, AND across filters:
      //   { predicate: ['play','perform'], noun: ['drums'] }
      //   => (play OR perform) AND drums
      //
      // The key shapes differ and callers need to match the right column:
      //   subjectVerb  'evan|drive'   (depSp)
      //   verbObject   'get|prius'    (depPo)
      //   predicate    'drive'        (depPredicates, bare verb lemma)
      //   noun         'prius'        (depNouns, bare noun lemma)
      //
      // Bounded: an unbounded array here becomes an unbounded SQL parameter.
      depFilters: Type.Optional(Type.Object({
        subjectVerb: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
        verbObject: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
        predicate: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
        noun: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
      })),
      // Structured axes that were populated at write time and never readable.
      // `speaker` is the first token of nearly every conversational memory;
      // `sessionKey` is a `d:YYYY-MM-DD` grouping of (brainId, validFrom).
      // Until now the only structured dimension a search could slice on was the
      // date, so "everything John said in that session" was not expressible.
      speaker: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
      sessionKey: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
    }),
  },
};

const AdminFeedbackListRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'List feedback for a memory item',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
  },
};

const MergeRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Collapse clusters of near-duplicate memories into ONE lossless survivor. Unlike /dedup (which keeps the newer of a pair and supersedes the older, losing any detail only the older one carried), merge writes a NEW memory covering the union and supersedes the whole cluster onto it — originals stay verbatim and asOf-queryable behind it. The model must reproduce every distinct fact or abstain, and abstentions leave the cluster untouched. DEFAULTS TO A DRY RUN: reports clustersFound without calling a model or writing anything. A real run (dryRun:false) also requires AP_MEMORY_MERGE_ENABLED and returns clustersMerged / clustersAbstained / memoriesSuperseded — read the abstention rate before trusting it.',
    body: Type.Optional(
      Type.Object({
        dryRun: Type.Optional(Type.Boolean()),
        threshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        maxClusters: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
        maxClusterSize: Type.Optional(Type.Number({ minimum: 2, maximum: 50 })),
      })
    ),
  },
};

const ConsolidateRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      "Run dedup + decay over this project's memory items. Same operation the (future) nightly cron will run; exposed here so admins can trigger on demand.",
  },
};

const InduceProceduresRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Induce candidate procedures from this project\'s VERIFIED reasoning traces. Clusters traces by the kind of question they answered and the tools they used, and returns one candidate per dense, consistent cluster with its support, consistency, source traces, and a grounded prompt for phrasing it. Only traces explicitly marked verified are eligible — unverified reasoning is never generalised into method. With promote=true each candidate is written as a PENDING procedure that appears in the review queue; it cannot be matched or served until a steward confirms it. Defaults to a dry run.',
    body: Type.Optional(
      Type.Object({
        brainId: Type.Optional(ApId),
        simThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        minSupport: Type.Optional(Type.Number({ minimum: 2, maximum: 1000 })),
        minConsistency: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        maxSources: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
        promote: Type.Optional(Type.Boolean()),
      })
    ),
  },
};

const ArchiveSweepRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Archive confirmed memories that are old and have not been recalled. Never deletes: archiving sets a timestamp, every retrieval arm skips the row, and restoring clears it. Pinned memories are exempt. A memory that has NEVER been recalled is judged on age alone rather than on lastAccessedAt, because lastAccessedAt is stamped at creation and would otherwise retire a freshly imported corpus for the crime of not having been searched yet. Dry by default; returns what it would archive and a per-reason count of what it skipped.',
    body: Type.Optional(
      Type.Object({
        projectId: Type.Optional(Type.String()),
        brainId: Type.Optional(ApId),
        dryRun: Type.Optional(Type.Boolean()),
        limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50000 })),
      })
    ),
  },
};

const SetArchivedRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Archive or restore a single memory. Archiving removes it from every retrieval path without destroying it; restoring returns it, with its original status intact. Pinning does not block this — pin governs what the usage numbers may decide on their own, not what a human may do.',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
    body: Type.Object({ archived: Type.Boolean() }),
  },
};

const SetPinnedRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Pin or unpin a memory. A pinned memory is exempt from automated archival sweeps.',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
    body: Type.Object({ pinned: Type.Boolean() }),
  },
};

const ListProcedurePacksRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'List the starter procedure packs this deployment can install. Packs are curated runbooks for domains where a step can be cheaply verified (a pod is running or it is not, a reconciliation balances or it does not) — which is where replaying a stored method beats re-deriving one. Served from the build, not the database, so the catalog always matches what install can actually write.',
  },
};

const InstallProcedurePacksRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Install starter procedures from one or more packs into this project. Every procedure lands PENDING in the review queue: these describe how a job is commonly done, not how it is done here, and a procedure is an instruction a model follows — so a steward keeps, edits, or discards each one before it can ever be matched or served. Idempotent by goal, so re-installing a pack does not duplicate procedures the project already has.',
    body: Type.Object({
      packIds: Type.Array(Type.String({ maxLength: 64 }), { minItems: 1, maxItems: 50 }),
      brainId: Type.Optional(ApId),
    }),
  },
};

const LearnSessionRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Review a completed agent WORK session for reusable method. Returns candidate PROCEDURE and FAILURE memories, plus every candidate the capture policy refused and the phrase it was refused on. Unlike /induce-procedures (corpus-grounded, retrospective) this reads a single session that just finished, including any corrections the user made during it. Candidates are filtered by a capture policy that refuses environment-dependent failures, blanket negative claims about tools, transient errors, and unresolved attempts written up as method. Dry by default; with persist=true each candidate is written as a PENDING item that appears in the review queue and cannot be served as method until a steward confirms it.',
    body: Type.Object({
      turns: Type.Array(
        Type.Object({
          role: Type.String({ maxLength: 64 }),
          content: Type.String({ minLength: 1 }),
        }),
        { minItems: 1, maxItems: 200 }
      ),
      projectId: Type.Optional(Type.String()),
      brainId: Type.Optional(ApId),
      sessionKey: Type.Optional(Type.String({ maxLength: 128 })),
      persist: Type.Optional(Type.Boolean()),
    }),
  },
};

const ConsolidationListRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'List flagged near-duplicate candidate pairs for human review (with per-status counts).',
    querystring: Type.Object({
      status: Type.Optional(
        Type.Union([
          Type.Literal('pending'),
          Type.Literal('approved'),
          Type.Literal('rejected'),
          Type.Literal('applied'),
        ])
      ),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
      offset: Type.Optional(Type.Number({ minimum: 0 })),
    }),
  },
};

const ConsolidationDecideRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'Approve (apply the merge) or reject flagged near-duplicate candidate pairs.',
    body: Type.Object({
      ids: Type.Array(Type.String(), { minItems: 1, maxItems: 500 }),
    }),
  },
};

const LlmConsolidateRoute = {
  ...AdminStewardSecurity,
  schema: {
    ...AdminStewardSecurity.schema,
    description:
      'LLM-driven deductive consolidation: read recent activity for a subject (or every subject if omitted), batch with existing observations, and emit create/update/supersede actions. Each observation gets proofCount + sourceMemoryIds for provenance.',
    body: Type.Object({
      subject: Type.Optional(
        Type.Object({
          kind: Type.String(),
          externalId: Type.String(),
        })
      ),
      windowDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
    }),
  },
};

const AdminDeleteRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Delete a memory item (admin)',
    params: Type.Object({ projectId: ApId, memoryId: ApId }),
  },
};

// ─── Knowledge-Graph route schemas ──────────────────────────────────

const ListEntitiesRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'List LIVE entities in the memory knowledge graph (admin)',
    querystring: Type.Object({
      type: Type.Optional(Type.String()),
      scope: Type.Optional(Type.String()),
      search: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
      offset: Type.Optional(Type.Number({ minimum: 0 })),
      // Include merged-away / expired entities. Default false.
      //
      // A superseded row is a TOMBSTONE, kept so edges holding the old id still
      // resolve — not a fact about the world. Listing them by default made this
      // endpoint report a correctly-merged graph as broken: a "John" that
      // canonicalisation had merged into one node still returned 89 dated
      // fragments, and that output produced a confident, wrong diagnosis twice
      // before anyone read `supersededById`.
      includeRetired: Type.Optional(Type.Boolean()),
    }),
  },
};

const CreateEntityRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Manually create a knowledge-graph entity',
    body: CreateMemoryEntityRequest,
  },
};

const GetEntityRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description: 'Get an entity plus its 1-hop outgoing edges',
    params: Type.Object({ projectId: ApId, entityId: ApId }),
    querystring: Type.Object({
      asOf: Type.Optional(Type.String()),
      // Off by default so existing consumers keep the entity-only shape they
      // were built against; the relationship editor turns it on because a
      // literal-object edge is still a relationship a human asserted.
      includeLiterals: Type.Optional(Type.Boolean()),
    }),
  },
};

const RetireEntityRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Retire an entity from the graph (bi-temporal)',
    params: Type.Object({ projectId: ApId, entityId: ApId }),
    body: Type.Object({
      at: Type.Optional(Type.String()),
    }),
  },
};

const OnboardingContextRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Assemble an onboarding briefing for a person entity by inheriting memory along their org chain (member_of / part_of)',
    params: Type.Object({ projectId: ApId, entityId: ApId }),
    querystring: Type.Object({
      locationId: Type.Optional(Type.String()),
      chatbotId: Type.Optional(Type.String()),
      chatIdentityId: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
      tokenBudget: Type.Optional(Type.Number({ minimum: 100, maximum: 8000 })),
    }),
  },
};

const CreateEdgeRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Manually create a knowledge-graph edge',
    body: CreateMemoryEdgeRequest,
  },
};

const RetireEdgeRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Retire an edge from the graph (bi-temporal). kind=change bounds it at `at`; kind=correction voids it as never-true.',
    params: Type.Object({ projectId: ApId, edgeId: ApId }),
    body: RetireMemoryEdgeRequest,
  },
};

const ReviseEdgeRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Replace one relationship assertion with another. Retires the existing edge and creates its successor in one transaction — there is deliberately no edge UPDATE, because a destructive write would destroy the bi-temporal history that makes "what did the graph believe on date X" answerable.',
    params: Type.Object({ projectId: ApId, edgeId: ApId }),
    body: ReviseMemoryEdgeRequest,
  },
};

const EdgeHistoryRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'The full supersession chain an edge belongs to, oldest first — what was claimed, over which period, on whose authority, and why it was replaced.',
    params: Type.Object({ projectId: ApId, edgeId: ApId }),
  },
};

const GraphPredicatesRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Distinct predicates in scope with edge counts, split by entity-object vs literal-object. Feeds the relationship editor\'s vocabulary control.',
    querystring: Type.Object({
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
    }),
  },
};

const TraverseRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Traverse the knowledge graph outward from a seed entity (1-3 hops)',
    body: TraverseGraphRequest,
  },
};

const ListEdgesRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Bulk list of currently-valid edges in scope. Powers the admin Knowledge Graph canvas (entity-to-entity only, since a literal has no node to draw) and, with includeLiterals, the relationship editor.',
    querystring: Type.Object({
      asOf: Type.Optional(Type.String()),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 10000 })),
      includeLiterals: Type.Optional(Type.Boolean()),
      predicates: Type.Optional(Type.Array(Type.String())),
    }),
  },
};

const GraphStatsRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Knowledge-graph statistics: entity/edge counts, extraction state',
  },
};

const GraphFacetsRoute = {
  ...AdminReadSecurity,
  schema: {
    ...AdminReadSecurity.schema,
    description:
      'Subject + predicate facets (memory counts) for slicing the memories list',
    querystring: Type.Object({
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    }),
  },
};

const ExtractionToggleRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description: 'Opt this project into or out of memory entity extraction',
    body: Type.Object({
      enabled: Type.Boolean(),
    }),
  },
};

const BackfillRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Extract entities + edges from existing memories that have not been processed yet. Batched. Returns counts plus `remaining` so the UI can loop until 0.',
    body: Type.Object({
      limit: Type.Optional(
        Type.Number({ minimum: 1, maximum: 200, default: 50 })
      ),
      dryRun: Type.Optional(Type.Boolean({ default: false })),
      // Re-extract rows that were ALREADY extracted. The work-list predicate is
      // "hash is null or content changed", which is right for catching up but
      // silently no-ops when the EXTRACTOR changed and the content did not —
      // exactly the case after a frame/schema change. Clearing the stored hash
      // for the scope puts every row back on the work-list. Destroys no
      // memories and no edges; extraction upserts by deterministic edge id.
      reset: Type.Optional(Type.Boolean({ default: false })),
    }),
  },
};

const BackfillStructuralRoute = {
  ...AdminWriteSecurity,
  schema: {
    ...AdminWriteSecurity.schema,
    description:
      'Build the deterministic STRUCTURAL graph (no LLM, idempotent) for structured items lacking a source edge. Optional brainId scope. Batched; returns edgesBefore/edgesAfter + `remaining` so the caller loops until 0.',
    body: Type.Object({
      brainId: Type.Optional(Type.String({ maxLength: BRAIN_ID_MAX_LENGTH })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000, default: 300 })),
    }),
  },
};
