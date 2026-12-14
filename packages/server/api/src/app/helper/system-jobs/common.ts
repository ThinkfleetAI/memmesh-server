import { ChannelInboundEvent, ChannelOutboundRequest, Flow, FlowId, FlowStatus, ProjectId } from '@activepieces/shared'
import { Job, JobsOptions } from 'bullmq'
import { Dayjs } from 'dayjs'

export enum SystemJobName {
    PIECES_ANALYTICS = 'pieces-analytics',
    PIECES_SYNC = 'pieces-sync',
    FILE_CLEANUP_TRIGGER = 'file-cleanup-trigger',
    TRIAL_TRACKER = 'trial-tracker',
    RUN_TELEMETRY = 'run-telemetry',
    DELETE_FLOW = 'delete-flow',
    UPDATE_FLOW_STATUS = 'update-flow-status',
    AI_CREDIT_UPDATE_CHECK = 'ai-credit-update-check',
    KNOWLEDGE_BASE_SYNC = 'knowledge-base-sync',
    AGENT_TASK = 'agent-task',
    SCHEDULED_TASK = 'scheduled-task',
    CHANNEL_INBOUND = 'channel-inbound',
    CHANNEL_OUTBOUND = 'channel-outbound',
    CHANNEL_HEARTBEAT = 'channel-heartbeat',
    CONTEXT_COMPACTION = 'context-compaction',
    AGENT_BENCHMARK_COMPUTE = 'agent-benchmark-compute',
    SANDBOX_HOURS_METERING = 'sandbox-hours-metering',
    MEETING_PROCESS = 'meeting-process',
    INTEGRATION_TOKEN_REFRESH = 'integration-token-refresh',
    INTEGRATION_SYNC = 'integration-sync',
    INTEGRATION_ACTION = 'integration-action',
    BOARD_TASK_RUN = 'board-task-run',
    BOARD_TASK_SWEEP = 'board-task-sweep',
    RUNNER_SWEEP = 'runner-sweep',
    GENERATE_BRIEFING = 'generate-briefing',
    WORKSPACE_IDLE_SWEEP = 'workspace-idle-sweep',
    WORKSPACE_USAGE_METERING = 'workspace-usage-metering',
    ORG_HEARTBEAT_TICK = 'org-heartbeat-tick',
    ORG_PROJECT_HEARTBEAT = 'org-project-heartbeat',
    ORG_POSITION_WAKEUP = 'org-position-wakeup',
    ORG_MONTHLY_BUDGET_RESET = 'org-monthly-budget-reset',
    ORG_LIFECYCLE_SCAN = 'org-lifecycle-scan',
    FLOW_RUN_ORPHAN_SWEEP = 'flow-run-orphan-sweep',
    DATA_CATALOG_SCAN = 'data-catalog-scan',
    OAUTH_HEALTH_CHECK = 'oauth-health-check',
    REVIEW_SYNC = 'review-sync',
    ENGAGEMENT_RULE = 'engagement-rule',
    ENGAGEMENT_HEARTBEAT = 'engagement-heartbeat',
    LEAD_SCRAPE_TICK = 'lead-scrape-tick',
    LEAD_PROFILE_ENRICH_TICK = 'lead-profile-enrich-tick',
    MEMORY_AUDIT_RETENTION = 'memory-audit-retention',
    MEMORY_EMBEDDING_BACKFILL = 'memory-embedding-backfill',
    MEMORY_GRAPH_BACKFILL_SWEEP = 'memory-graph-backfill-sweep',
    // Renders NEW graph edges into the semantic index. Without it an edge
    // written today is invisible to search forever: the fact arm reads only
    // memory_query_index, and nothing but a manual backfill ever wrote to it.
    MEMORY_KG_FACT_INDEX_SWEEP = 'memory-kg-fact-index-sweep',
    // Session-scoped fact extraction. OPT-IN per project: one LLM call per
    // session, so unlike the fact-index sweep it spends real money and must
    // never run for a project that did not ask for it.
    MEMORY_SESSION_EXTRACT_SWEEP = 'memory-session-extract-sweep',
    // Secrets broker: flip elapsed access grants to `expired` so the audit view
    // is truthful and the active-grant set stays small.
    SECRET_GRANT_SWEEP = 'secret-grant-sweep',
    // Episodic→semantic consolidation (PPA-32-aligned). Nightly sleep-time
    // pass: per active project, run the dedup + forgetting-curve decay
    // consolidator (memoryConsolidatorService.runAll). Idempotent and
    // env-gated (AP_MEMORY_CONSOLIDATION_ENABLED, default OFF). Drained by
    // the memory-predict WORKER_AND_APP tier like the other memory jobs.
    CONSOLIDATE_MEMORIES = 'consolidate-memories',
    // Auto-learned specialized brains (issue #181). Recurring tick: for every
    // project that opted in (memorySettings.autoBrain.enabled), induce
    // reasoning memories from the project's own stored memories and
    // create/update ONE DRAFT brain from them for human review. Idempotent and
    // env-gated (AP_MEMORY_AUTO_BRAIN_ENABLED, default OFF) — never
    // auto-publishes. Drained by the memory-predict WORKER_AND_APP tier like
    // the other memory jobs.
    MEMORY_AUTO_BRAIN_TICK = 'memory-auto-brain-tick',
    MARKETPLACE_SETTLEMENT = 'marketplace-settlement',
    // Typed-attribute ingest — decouples high-volume structured/numeric
    // observation writes (credit scores, sensor readings, balances) from the
    // request path. The worker validates + folds each batch into the engine's
    // per-subject accumulators via gRPC. Keeps ingest horizontally scalable.
    MEMORY_TYPED_OBSERVATION_INGEST = 'memory-typed-observation-ingest',
    // License-state reconcile — hourly. billingSyncService.syncPlatform for
    // every platform, so the engine-facing platform_license_state stays in
    // sync with Lago even when a subscription.* webhook was never delivered
    // (subscription predates the webhook, endpoint was down, event dropped).
    // Idempotent: each run just re-derives the current tier/caps and upserts.
    LICENSE_STATE_RECONCILE = 'license-state-reconcile',
    // Lattice — every 15 min, scans active behavior_pattern memory items
    // whose nextExpectedAt + tolerance has elapsed without an offsetting
    // PURCHASE event. Emits PATTERN_BREAK contact events; the existing
    // dispatchEventTriggeredRules path picks them up.
    LATTICE_PATTERN_MONITOR = 'lattice-pattern-monitor',
    // Lattice pre-emptive prediction (PPA-41 claim 3) — runs daily,
    // scores patterns whose nextExpectedAt is within the upcoming
    // lookahead window, emits PATTERN_AT_RISK events when the
    // composite risk score exceeds the threshold. Same dispatch path
    // as PATTERN_BREAK; engagement rules wire up identically.
    LATTICE_PREDICTION_TICK = 'lattice-prediction-tick',
    // Daily birthday / anniversary sweep — scans contacts whose
    // `birthday` or `customerSince` month+day matches today's local
    // date, emits BIRTHDAY_TODAY / ANNIVERSARY_TODAY ContactEvents
    // that engagement rules pick up via triggerConfig.eventType.
    REWARDS_BIRTHDAY_SWEEP = 'rewards-birthday-sweep',
    /**
     * Daily sweep of FAILED review_request rows. Retries each row
     * once (capped via metadata.retryAttempts ≤ 1) if it's between
     * 1h and 7d old. After 2 total attempts (initial + 1 retry) we
     * give up — typically means the phone/email is dead.
     */
    REVIEW_REQUEST_RETRY_SWEEP = 'review-request-retry-sweep',
    // One-shot historical-customer backfill enqueued right after a
    // commerce_platform_connection is created. Pulls customers from the
    // source-system in pages, upserts each into the platform via
    // customerService, and writes progress back to the connection's
    // metadata jsonb so the connection tile can render a live status.
    COMMERCE_BACKFILL = 'commerce-backfill',
    // Sources / Imports — every minute, sweep due ImportSource rows and
    // enqueue an IMPORT_SOURCE_RUN per source.
    IMPORT_SOURCE_TICK = 'import-source-tick',
    // One-shot run of a single ImportSource. Fired by the tick sweeper
    // above on a schedule, or by the /sources UI's "Sync now" button.
    IMPORT_SOURCE_RUN = 'import-source-run',
    // One-shot bulk memory export. Enqueued by the Exports UI: pages a
    // project's memory items, serializes + gzips them into the file store,
    // and writes the artifact ref back to the memory_export row. Long-
    // running, so it gets an extended worker timeout (see system-job.ts).
    MEMORY_EXPORT_RUN = 'memory-export-run',
}

type MeetingProcessJobData = {
    meetingId: string
    projectId: string
    platformId: string
}

type DeleteFlowDurableSystemJobData =  {
    flow: Flow
    preDeleteDone: boolean
    dbDeleteDone: boolean
}

type UpdateFlowStatusDurableSystemJobData =  {
    id: FlowId
    projectId: ProjectId
    newStatus: FlowStatus
    preUpdateDone: boolean
}

type AiCreditUpdateCheckSystemJobData = {
    apiKeyHash: string
    platformId: string
}

type AgentTaskSystemJobData = {
    chatbotId: string
    sessionId: string
    userMessage: string
    platformId: string
    projectId: string
    attachmentFileIds?: string[]
    chatIdentityId?: string
}

type ScheduledTaskSystemJobData = {
    scheduledTaskId: string
    projectId: string
}

type ChannelInboundJobData = {
    channelInboundEvent: ChannelInboundEvent
}

type ChannelOutboundJobData = {
    channelOutboundRequest: ChannelOutboundRequest
}

type ChannelHeartbeatJobData = {
    chatbotId: string
    platformId: string
    projectId: string
}

type ContextCompactionJobData = {
    chatbotId: string
    sessionId: string
    projectId: string
    platformId: string
}

type IntegrationSyncJobData = {
    syncId: string
    syncConfigId: string
    connectionId: string
    providerConfigKey: string
    projectId: string
    platformId: string
    syncType: 'FULL' | 'INCREMENTAL'
}

type IntegrationActionJobData = {
    actionName: string
    connectionId: string
    providerConfigKey: string
    projectId: string
    platformId: string
    input: Record<string, unknown>
    operationId: string
}

type BoardTaskRunJobData = {
    taskId: string
    columnId: string
    crewProjectId: string
    projectId: string
    platformId: string
    chatbotId: string
    attempt: number
}

type GenerateBriefingJobData = {
    projectId: string
    platformId: string
}

type OrgPositionWakeupJobData = {
    positionId: string
    projectId: string
    source: string
    payload?: Record<string, unknown>
}

type OrgProjectHeartbeatJobData = {
    projectId: string
}

type EngagementRuleSystemJobData = {
    engagementRuleId: string
    projectId: string
    targetContactId?: string
}

type MemoryEmbeddingBackfillJobData = {
    memoryItemId: string
    platformId: string
}

export type TypedObservationInput = {
    id?: string
    attributeKey: string
    subjectKind: string
    subjectExternalId: string
    valueNumeric?: number
    valueText?: string
    valueBool?: boolean
    valueTs?: string
    observedAt: string
    source?: string
    trust?: number
}

export type MemoryTypedObservationIngestJobData = {
    platformId: string
    projectId?: string
    observations: TypedObservationInput[]
}

type SystemJobDataMap = {
    [SystemJobName.PIECES_ANALYTICS]: Record<string, never>
    [SystemJobName.PIECES_SYNC]: Record<string, never>
    [SystemJobName.FILE_CLEANUP_TRIGGER]: Record<string, never>
    [SystemJobName.RUN_TELEMETRY]: Record<string, never>
    [SystemJobName.TRIAL_TRACKER]: Record<string, never>
    [SystemJobName.DELETE_FLOW]: DeleteFlowDurableSystemJobData
    [SystemJobName.UPDATE_FLOW_STATUS]: UpdateFlowStatusDurableSystemJobData
    [SystemJobName.AI_CREDIT_UPDATE_CHECK]: AiCreditUpdateCheckSystemJobData
    [SystemJobName.KNOWLEDGE_BASE_SYNC]: Record<string, never>
    [SystemJobName.AGENT_TASK]: AgentTaskSystemJobData
    [SystemJobName.SCHEDULED_TASK]: ScheduledTaskSystemJobData
    [SystemJobName.CHANNEL_INBOUND]: ChannelInboundJobData
    [SystemJobName.CHANNEL_OUTBOUND]: ChannelOutboundJobData
    [SystemJobName.CHANNEL_HEARTBEAT]: ChannelHeartbeatJobData
    [SystemJobName.CONTEXT_COMPACTION]: ContextCompactionJobData
    [SystemJobName.AGENT_BENCHMARK_COMPUTE]: Record<string, never>
    [SystemJobName.SANDBOX_HOURS_METERING]: Record<string, never>
    [SystemJobName.MEETING_PROCESS]: MeetingProcessJobData
    [SystemJobName.INTEGRATION_TOKEN_REFRESH]: Record<string, never>
    [SystemJobName.INTEGRATION_SYNC]: IntegrationSyncJobData
    [SystemJobName.INTEGRATION_ACTION]: IntegrationActionJobData
    [SystemJobName.BOARD_TASK_RUN]: BoardTaskRunJobData
    [SystemJobName.BOARD_TASK_SWEEP]: Record<string, never>
    [SystemJobName.RUNNER_SWEEP]: Record<string, never>
    [SystemJobName.GENERATE_BRIEFING]: GenerateBriefingJobData
    [SystemJobName.WORKSPACE_IDLE_SWEEP]: Record<string, never>
    [SystemJobName.WORKSPACE_USAGE_METERING]: Record<string, never>
    [SystemJobName.ORG_HEARTBEAT_TICK]: Record<string, never>
    [SystemJobName.ORG_PROJECT_HEARTBEAT]: OrgProjectHeartbeatJobData
    [SystemJobName.ORG_POSITION_WAKEUP]: OrgPositionWakeupJobData
    [SystemJobName.ORG_MONTHLY_BUDGET_RESET]: Record<string, never>
    [SystemJobName.ORG_LIFECYCLE_SCAN]: Record<string, never>
    [SystemJobName.FLOW_RUN_ORPHAN_SWEEP]: Record<string, never>
    [SystemJobName.DATA_CATALOG_SCAN]: Record<string, never>
    [SystemJobName.OAUTH_HEALTH_CHECK]: Record<string, never>
    [SystemJobName.REVIEW_SYNC]: Record<string, never>
    [SystemJobName.ENGAGEMENT_RULE]: EngagementRuleSystemJobData
    [SystemJobName.ENGAGEMENT_HEARTBEAT]: Record<string, never>
    [SystemJobName.LEAD_SCRAPE_TICK]: Record<string, never>
    [SystemJobName.LEAD_PROFILE_ENRICH_TICK]: Record<string, never>
    [SystemJobName.MEMORY_AUDIT_RETENTION]: Record<string, never>
    [SystemJobName.LICENSE_STATE_RECONCILE]: Record<string, never>
    [SystemJobName.MEMORY_EMBEDDING_BACKFILL]: MemoryEmbeddingBackfillJobData
    [SystemJobName.MEMORY_GRAPH_BACKFILL_SWEEP]: Record<string, never>
    [SystemJobName.MEMORY_KG_FACT_INDEX_SWEEP]: Record<string, never>
    [SystemJobName.MEMORY_SESSION_EXTRACT_SWEEP]: Record<string, never>
    [SystemJobName.SECRET_GRANT_SWEEP]: Record<string, never>
    [SystemJobName.CONSOLIDATE_MEMORIES]: Record<string, never>
    [SystemJobName.MEMORY_AUTO_BRAIN_TICK]: Record<string, never>
    [SystemJobName.MARKETPLACE_SETTLEMENT]: Record<string, never>
    [SystemJobName.MEMORY_TYPED_OBSERVATION_INGEST]: MemoryTypedObservationIngestJobData
    [SystemJobName.LATTICE_PATTERN_MONITOR]: Record<string, never>
    [SystemJobName.LATTICE_PREDICTION_TICK]: Record<string, never>
    [SystemJobName.REWARDS_BIRTHDAY_SWEEP]: Record<string, never>
    [SystemJobName.REVIEW_REQUEST_RETRY_SWEEP]: Record<string, never>
    [SystemJobName.COMMERCE_BACKFILL]: CommerceBackfillJobData
    [SystemJobName.IMPORT_SOURCE_TICK]: Record<string, never>
    [SystemJobName.IMPORT_SOURCE_RUN]: ImportSourceRunJobData
    [SystemJobName.MEMORY_EXPORT_RUN]: MemoryExportRunJobData
}

export type CommerceBackfillJobData = {
    platformConnectionId: string
    projectId: string
    platformId: string
}

export type ImportSourceRunJobData = {
    sourceId: string
    projectId: string
    platformId: string
    triggeredByUserId?: string | null
    trigger: 'schedule' | 'manual'
}

export type MemoryExportRunJobData = {
    exportId: string
    projectId: string
    platformId: string
}

export type SystemJobData<T extends SystemJobName = SystemJobName> = T extends SystemJobName ? SystemJobDataMap[T] : never

export type SystemJobDefinition<T extends SystemJobName> = {
    name: T
    data: SystemJobData<T>
    jobId?: string
}

export type SystemJobHandler<T extends SystemJobName = SystemJobName> = (data: SystemJobData<T>) => Promise<void>

type OneTimeJobSchedule = {
    type: 'one-time'
    date: Dayjs
}

type RepeatedJobSchedule = {
    type: 'repeated'
    cron: string
    timezone?: string
}

export type JobSchedule = OneTimeJobSchedule | RepeatedJobSchedule

type UpsertJobParams<T extends SystemJobName> = {
    job: SystemJobDefinition<T>
    schedule: JobSchedule
    customConfig?: JobsOptions
}

export type SystemJobSchedule = {
    init(): Promise<void>
    isWorkerRunning(): boolean
    upsertJob<T extends SystemJobName>(params: UpsertJobParams<T>): Promise<void>
    getJob<T extends SystemJobName>(jobId: string): Promise<Job<SystemJobData<T>> | undefined>
    close(): Promise<void>
}
