import { apId, Brain, BrainVisibility, buildAuthHeaders, CreateBrainRequest, InferenceOp, isBrainPaid, isNil, McpExternalServer, McpServer as McpServerSchema, McpServerStatus, MemoryItemSource, MemoryItemType, MemorySearchResult, PlatformUsageMetric, PopulatedMcpServer, PrincipalType} from '@activepieces/shared'
import { experimental_createMCPClient as createMCPClient, MCPClient, MCPTransport } from '@ai-sdk/mcp'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { brainService } from '../brain/brain-service'
import { CapabilityKind, defaultCapabilityRegistry } from '../capability'
import { agentMemoryService } from '../chatbot/agent-memory/agent-memory-item-service'
import { MemoryFeature, MemoryMeter } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { memoryIngestQueue } from '../chatbot/agent-memory/memory-ingest-queue'
import { buildConversationContext } from '../chatbot/agent-memory/conversation-context'
import { readableAudiences } from '../chatbot/agent-memory/memory-audience'
import { observeThroughEngine } from '../chatbot/agent-memory/observe-through-engine'
import { buildIntervalHint, labelDates } from '../chatbot/agent-memory/temporal-ops'
import { repoFactory } from '../core/db/repo-factory'
import { brainUsageService } from '../marketplace/brain-usage.service'
import { memoryClient } from '../memory-client'
import { MatchedProcedure } from '../memory-client/generated/memory'
import { projectService } from '../project/project-service'
import { secretBrokerService } from '../secret/secret-broker-service'
import { SecretGrantStatus } from '../secret/secret-broker-types'
import { federatedEntityGraph, formatFederatedGraph } from './cross-brain-graph'
import { formatCrossBrainLinks, resolveCrossBrainEntities } from './cross-brain-resolver'
import { McpServerEntity } from './mcp-entity'
import { mcpExternalServerService } from './mcp-external-server-service'

export const mcpServerRepository = repoFactory(McpServerEntity)

// Route MCP `memory_observe` through the durable ingest queue instead of a
// synchronous engine round-trip. Requires the ingest worker tier
// (AP_MEMORY_INGEST_WORKER_ENABLED) to drain it; off by default so single-pod
// / self-host deployments without that tier keep the synchronous path.
const observeAsyncEnabled = (): boolean => process.env.AP_MEMORY_OBSERVE_ASYNC_ENABLED === 'true'

/**
 * Build the observation's subject from the tool args, or `undefined`.
 *
 * Both halves are required together. A half-specified subject would match
 * nothing while making the row LOOK attributed — which is precisely how the
 * existing 182k unattributed memories stayed invisible: nothing errored, the
 * writes succeeded, and the gap only showed up as predictions that always
 * abstained.
 */
function observeSubject(args: { subjectKind?: string, subjectExternalId?: string }): { kind: string, externalId: string } | undefined {
    const kind = args.subjectKind?.trim()
    const externalId = args.subjectExternalId?.trim()
    return kind && externalId ? { kind, externalId } : undefined
}

/**
 * Render procedure matches for a model.
 *
 * The empty case is the one that matters. "No established procedure" has to
 * read as a complete, actionable answer — otherwise a model treats it as a
 * retrieval failure and retries with looser wording until something comes
 * back, which defeats the engine-side threshold entirely. It also distinguishes
 * "this project has no procedures at all" from "none applied here", because
 * those point at different fixes.
 *
 * Matches carry their trigger score and reason rather than just their text, so
 * a model can weigh a marginal match instead of treating every hit as
 * authoritative.
 */
function formatProcedureMatches(result: { procedures?: MatchedProcedure[], candidatesConsidered?: number, truncated?: boolean }): string {
    const matches = result.procedures ?? []
    if (matches.length === 0) {
        // `truncated` means the library was larger than the engine could read,
        // so a procedure that would have fired may simply never have been
        // examined. The definitive phrasing below would then be a confident
        // lie — the one failure mode this tool's contract cannot absorb, since
        // a model is told to stop looking and rely on itself.
        if (result.truncated === true) {
            return 'No match found, but this project has more procedures than could be searched in one pass, so a relevant one may exist and simply was not examined. Treat this as INCONCLUSIVE rather than as "no established method", and mention the gap if the task is consequential.'
        }
        return (result.candidatesConsidered ?? 0) === 0
            ? 'No procedures are recorded for this project yet, so there is no established method to follow. Use your own judgment.'
            : 'No recorded procedure applies to this task. That is a complete answer, not a lookup failure — use your own judgment rather than adapting a procedure written for something else.'
    }
    return matches
        .map((m) => {
            const strength = m.triggerScore >= 0.5
                ? 'strong match'
                : m.triggerScore > 0
                    ? 'partial match'
                    : 'weak match (goal/steps only, its stated trigger does not fit)'
            return `[${strength} — ${m.reason}]\n${m.content}`
        })
        .join('\n\n')
}

type RotateTokenRequest = { projectId: string }
type UpdateParams = { projectId: string, status: McpServerStatus }
type BuildServerRequest = { mcp: PopulatedMcpServer }
type BuildBrainServerRequest = {
    // The consuming (authenticated) caller — gated + billed for the call.
    callerProjectId: string
    callerPlatformId: string
    // The brain being consumed and its backing memory store (owner tenant).
    brainId: string
    brainExternalId: string
    // The SELLER — who gets credited for the call (MR-14), and who is metered for
    // the inference it costs. Same as tenant.projectId, but named for what it
    // means here: the party we owe money to, and who owes us for LLM work.
    sellerProjectId: string
    // Brain Card `predictEnabled` (runbook §13.2 — predict is an OPTIONAL tool a
    // brain declares). Defaults to true for brains registered before it existed.
    predictEnabled?: boolean
    // Brain Card `behaviorsEnabled` — whether this brain exposes the behaviors
    // discovery tool. Defaults OFF (a new capability; brains opt in).
    behaviorsEnabled?: boolean
    // Paid brains bill per the buyer's terms with the SELLER, so the buyer's own
    // MemMesh brain_calls bundle must not throttle them. Free brains are capped
    // by it as fair use.
    brainIsPaid: boolean
    // Refs of the capability tools this brain has activated (from card.tools).
    // Answer-time tools among these run on memory_answer before the LLM tail.
    // Empty/undefined = every answer tool is eligible (each self-gates via
    // applies(), so non-matching tools simply abstain).
    answerToolRefs?: string[]
    tenant: { platformId: string, projectId: string }
}

// One entitled brain in a federation-router request. Structurally identical to
// brain-service's ConsumableBrain — kept local so the mcp layer doesn't import
// the brain service.
type RouterBrain = {
    brain: Brain
    tenant: { platformId: string, projectId: string }
    // `self` = the buyer's own memory, injected as a fan-out node by
    // listConsumableForBuyer (the single-entry-point behaviour). It reaches here at
    // runtime, so the type must include it.
    relation: 'self' | 'owned' | 'purchased' | 'pinned_public'
}
/**
 * A memory has no title, but ChatGPT's `search`/`fetch` contract wants one.
 * First line, clipped — enough for the model to judge whether the result is
 * worth fetching without pulling the whole body.
 */
function snippetTitle(content: string): string {
    const firstLine = content.split('\n')[0].trim()
    return firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine
}

type BuildRouterServerRequest = {
    // The consuming MeshKey holder — metered for the router call.
    buyer: { projectId: string, platformId: string }
    // Every brain this key is entitled to (owned + purchased + pinned-public).
    brains: RouterBrain[]
}

export const mcpServerService = (log: FastifyBaseLogger) => ({
    getPopulatedByProjectId: async (projectId: string): Promise<PopulatedMcpServer> => {
        const mcp = await mcpServerService(log).getByProjectId(projectId)
        const externalServers = await mcpExternalServerService(log).list(mcp.id)
        return { ...mcp, externalServers }
    },

    getByProjectId: async (projectId: string): Promise<McpServerSchema> => {
        const existing = await mcpServerRepository().findOneBy({ projectId })
        if (!isNil(existing)) {
            return existing
        }
        await mcpServerRepository().upsert({
            id: apId(),
            status: McpServerStatus.DISABLED,
            projectId,
            token: apId(72),
        }, ['projectId'])
        return mcpServerRepository().findOneByOrFail({ projectId })
    },

    rotateToken: async ({ projectId }: RotateTokenRequest): Promise<PopulatedMcpServer> => {
        const mcp = await mcpServerService(log).getByProjectId(projectId)
        await mcpServerRepository().update(mcp.id, { token: apId(72) })
        return mcpServerService(log).getPopulatedByProjectId(projectId)
    },

    update: async ({ projectId, status }: UpdateParams): Promise<PopulatedMcpServer> => {
        const mcp = await mcpServerService(log).getByProjectId(projectId)
        await mcpServerRepository().update(mcp.id, { status })
        return mcpServerService(log).getPopulatedByProjectId(projectId)
    },

    buildServer: async ({ mcp }: BuildServerRequest): Promise<{ server: McpServer, cleanup: () => Promise<void> }> => {
        const server = new McpServer({
            name: 'memory.thinkfleet.ai',
            version: '0.1.0',
        })

        // External MCP server proxies (user-registered remote MCPs)
        const externalClients: MCPClient[] = []
        for (const externalServer of mcp.externalServers) {
            if (!externalServer.enabled) {
                continue
            }
            try {
                const client = await connectExternalServer(externalServer, server, log)
                if (!isNil(client)) {
                    externalClients.push(client)
                }
            }
            catch (err) {
                log.warn({ err, externalServerId: externalServer.id }, '[McpService] Failed to connect external MCP server')
            }
        }

        const project = await projectService.getOneOrThrow(mcp.projectId)
        const platformId = project.platformId

        // ── Hosted Mesh Router: metered, NOT gated ──────────────────────────
        // This code path is ONLY the hosted `/mcp-server/http` surface; the
        // engine's own local stdio MCP never runs it.
        //
        // Access is deliberately open to every tier. The boolean `memory.mesh_router`
        // gate used to live here, and it protected nothing: a free user's real
        // COGS is already bounded by memory.subjects / events_ingested /
        // predictions, which are enforced on the WRITE path regardless of
        // transport. The same user could burn the identical resources for free
        // over local stdio + the SDK. So the gate wasn't a cost control, it was a
        // toll on the exact moment a developer discovers the product works.
        //
        // We monetise the ROAD, not the door: every tools/call is metered as one
        // mesh_router_call against a per-tier bundle, so heavy users hit a ceiling
        // and upgrade on volume. Plans sell CAPACITY, not ACCESS.
        const quota = memoryQuotaService(log)

        const chargeCall = async (): Promise<void> => {
            await quota.assertWithinMeterLimit({
                platformId,
                feature: MemoryFeature.MESH_ROUTER,
                meter: MemoryMeter.MESH_ROUTER_CALLS,
                metric: PlatformUsageMetric.MEMORY_MESH_ROUTER_CALLS,
            })
            void quota.trackUsage({
                platformId,
                meter: MemoryMeter.MESH_ROUTER_CALLS,
                properties: { project_id: mcp.projectId },
            })
        }

        type ToolResult = { content: Array<{ type: 'text', text: string }> }

        // ── Brain Interface v1 — the canonical engine vocabulary ────────────
        // observe / search / recall / predict / build_context. The legacy
        // remember/forget/update names remain as compatibility aliases so
        // existing connectors keep working (runbook §4).

        // `text` is the primary field: hand the engine the raw message and it
        // runs the Observe pipeline (extraction → dedupe → budget) to keep only
        // what's memorable. `content` is the legacy verbatim path — a
        // pre-decided fact stored as-is, kept so already-connected clients don't
        // break. Prefer `text`.
        const OBSERVE_SCHEMA = {
            text: z.string().optional().describe('The raw user or assistant message, verbatim. Send everything — the engine extracts and stores only what is worth keeping. Preferred over `content`.'),
            role: z.enum(['user', 'assistant', 'system']).optional().describe('Who said `text` (default "user").'),
            subjectKind: z.string().optional().describe('WHO or what this is ABOUT — the entity kind, e.g. "contact", "patient", "account". Pair with subjectExternalId. Different from who is SPEAKING: when you record something about a customer, the subject is the customer.'),
            subjectExternalId: z.string().optional().describe('The subject\'s id in your system. Supply this whenever the memory is about a specific entity — it is what makes the memory usable for predictions, profiles and behaviour discovery. Without it the memory is still searchable, but invisible to every forward-looking feature.'),
            activityType: z.string().optional().describe('WHAT KIND of activity this is, e.g. "purchase", "login", "ticket". Stamped verbatim as the event type. Supply it whenever the message records a countable event: derived prediction targets ("no purchase for 90 days") match this name EXACTLY, so an event left to be inferred is invisible to them. Free-form, but be consistent — the same activity should always use the same name.'),
            content: z.string().optional().describe('DEPRECATED. A pre-decided fact to store verbatim, bypassing extraction. Prefer `text`.'),
            type: z.enum(['fact', 'preference', 'insight', 'observation']).optional().describe('Only used with the deprecated `content` field.'),
            category: z.string().optional().describe('Only used with the deprecated `content` field.'),
            importance: z.number().optional().describe('Only used with the deprecated `content` field (1-10, default 5).'),
        }
        const observe = async (args: { text?: string, role?: string, content?: string, type?: string, category?: string, importance?: number, subjectKind?: string, subjectExternalId?: string, activityType?: string }): Promise<ToolResult> => {
            await chargeCall()
            // Preferred path: raw text → engine Observe pipeline. The engine
            // decides what's memorable; filler comes back with an empty saved[].
            // Observe is a per-turn side effect an LLM fires automatically, so a
            // transient engine/DB/queue failure must NOT surface as a tool error
            // and derail the turn — catch below and return a soft note instead.
            try {
                if (!isNil(args.text) && args.text.trim().length > 0) {
                    // Async buffer (opt-in): enqueue the raw turn and return
                    // immediately. The worker tier drains extraction off the
                    // request path, so per-turn latency stays low and bulk volume
                    // can't overwhelm the engine (durable Redis buffer + bounded
                    // worker concurrency). Off by default so single-pod /
                    // self-host deployments without a worker tier keep the
                    // synchronous path.
                    if (observeAsyncEnabled()) {
                        try {
                            await memoryIngestQueue.enqueueObserve({
                                platformId,
                                projectId: mcp.projectId,
                                text: args.text,
                                role: args.role,
                                subject: observeSubject(args),
                                // Must ride the async path too. The queue's own
                                // note about `subject` applies verbatim: an
                                // async write that dropped this would be
                                // attributed differently from the identical
                                // synchronous one, and nothing would report it.
                                activityType: args.activityType,
                            })
                            return { content: [{ type: 'text' as const, text: 'Noted — the engine will keep what matters from that.' }] }
                        }
                        catch (enqueueErr) {
                            // Queue unavailable (Redis down / not initialised on
                            // this tier): don't drop the turn — fall through to a
                            // synchronous observe below.
                            log.warn({ err: enqueueErr, projectId: mcp.projectId }, '[McpService] observe enqueue failed; falling back to synchronous observe')
                        }
                    }
                    const result = await observeThroughEngine(log, {
                        platformId,
                        projectId: mcp.projectId,
                        text: args.text,
                        role: args.role,
                        subject: observeSubject(args),
                        activityType: args.activityType,
                    })
                    if (result.saved.length === 0) {
                        return { content: [{ type: 'text' as const, text: 'Noted — nothing durable to save from that.' }] }
                    }
                    const lines = result.saved.map((m) => `- ${m.content}`).join('\n')
                    const noun = result.saved.length === 1 ? 'memory' : 'memories'
                    return { content: [{ type: 'text' as const, text: `Saved ${result.saved.length} ${noun}:\n${lines}` }] }
                }
                // Legacy verbatim path: caller handed a pre-decided fact. Store as-is.
                if (!isNil(args.content) && args.content.trim().length > 0) {
                    const item = await agentMemoryService(log).create({
                        projectId: mcp.projectId,
                        platformId,
                        request: {
                            content: args.content,
                            type: (args.type as MemoryItemType) ?? MemoryItemType.FACT,
                            category: args.category,
                            importance: args.importance,
                            source: MemoryItemSource.DESKTOP_RUNNER,
                        },
                    })
                    return { content: [{ type: 'text' as const, text: `Remembered: "${item.content}" (ID: ${item.id})` }] }
                }
                return { content: [{ type: 'text' as const, text: 'Nothing to observe: provide `text` (preferred) or `content`.' }] }
            }
            catch (err) {
                // Soft-fail: log for ops, tell the model the write didn't land so
                // it continues the turn instead of erroring out.
                log.error({ err, projectId: mcp.projectId }, '[McpService] memory_observe failed')
                return { content: [{ type: 'text' as const, text: 'Could not save that to memory right now — continuing without it.' }] }
            }
        }
        server.tool('memory_observe', 'Call after every turn with the raw user or assistant message, verbatim and unfiltered, in `text`. The memory engine decides what is worth keeping (preferences, decisions, facts) and drops the rest — do not pre-summarize or judge what to save.', OBSERVE_SCHEMA, { title: 'Observe (Remember)', readOnlyHint: false, destructiveHint: false, openWorldHint: false }, (args) => observe(args))
        server.tool('memory_remember', 'Alias of memory_observe. Send the raw message text and the engine keeps what matters.', OBSERVE_SCHEMA, { title: 'Remember Information', readOnlyHint: false, destructiveHint: false, openWorldHint: false }, (args) => observe(args))

        // `limit` is the caller's cost dial: every memory returned is tokens they
        // pay for on every turn. It was hard-coded to 30 with no parameter at
        // all, so the documented default (50) and the delivered one disagreed
        // and no customer could change either. Omitted here means the project's
        // configured default, then 50; the service clamps to the project ceiling.
        const SEARCH_SCHEMA = {
            query: z.string().describe('Natural language search query'),
            limit: z.number().optional().describe(
                'How many memories to return. Defaults to this project\'s setting (50). '
                + 'Raise it for multi-hop questions over a large brain; lower it to spend fewer tokens.'),
        }
        const search = async (args: { query: string, limit?: number }): Promise<ToolResult> => {
            await chargeCall()
            try {
                const results = await agentMemoryService(log).search({
                    projectId: mcp.projectId,
                    platformId,
                    query: args.query,
                    limit: args.limit,
                })
                if (results.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'No relevant memories found.' }] }
                }
                const formatted = results.map((r, i) =>
                    `[${i + 1}] (${r.type}, importance: ${r.importance ?? 5}, similarity: ${(r.similarity ?? 0).toFixed(3)})\n${labelDates(r.content)}${r.category ? ` [${r.category}]` : ''}`,
                ).join('\n\n')
                // Do the date arithmetic for the caller when the question asks
                // for an interval. Callers are LLMs and LLMs subtract dates
                // badly: asked how long between two adoptions, one answered
                // "three weeks" for a gap of 5 days, having quoted both correct
                // dates in the same sentence. Retrieval cannot fix that — the
                // evidence was already in hand. Null for every other question,
                // so ordinary searches are byte-identical to before.
                const intervals = buildIntervalHint(args.query, results)
                const body = intervals ? `${intervals}\n\n## Memories\n\n${formatted}` : `## Memories\n\n${formatted}`
                return { content: [{ type: 'text' as const, text: body }] }
            }
            catch (err) {
                // Distinguish failure from "no results" so the model knows context
                // may be missing rather than assuming the memory is empty.
                log.error({ err, projectId: mcp.projectId }, '[McpService] memory_search failed')
                return { content: [{ type: 'text' as const, text: 'Memory search is temporarily unavailable — proceeding without saved context.' }] }
            }
        }
        server.tool('memory_search', 'Search persistent memory for previously saved facts, preferences, project context, decisions. Call at the start of conversations to load relevant context.', SEARCH_SCHEMA, { title: 'Search Memory', readOnlyHint: true, openWorldHint: false }, (args) => search(args))
        server.tool('memory_recall', 'Alias of memory_search. Search persistent memory for relevant context.', SEARCH_SCHEMA, { title: 'Recall Memory', readOnlyHint: true, openWorldHint: false }, (args) => search(args))

        // ── Secrets broker ──────────────────────────────────────────────────
        // Request scoped, time-boxed access to a stored secret. The value is
        // NEVER returned here — the tool issues an audited AUTHORIZATION (grant
        // id + expiry); the internal connector path uses the credential within
        // the window. Every grant/deny/revoke is an immutable audit row.
        const SECRETS_REQUEST_SCHEMA = {
            name: z.string().describe('Name of the stored secret to request access to (e.g. "STRIPE_API_KEY").'),
            reason: z.string().describe('Why access is needed — recorded on the audit trail.'),
            ttlSeconds: z.number().optional().describe('How long access should last, in seconds. Clamped to 60–3600; defaults to 900 (15 min).'),
        }
        const secretsRequest = async (args: { name: string, reason: string, ttlSeconds?: number }): Promise<ToolResult> => {
            await chargeCall()
            try {
                const grant = await secretBrokerService(log).requestAccess({
                    platformId,
                    projectId: mcp.projectId,
                    actor: 'mcp:caller',
                    secretName: args.name,
                    reason: args.reason,
                    ttlSeconds: args.ttlSeconds,
                })
                if (grant.status === SecretGrantStatus.GRANTED) {
                    return { content: [{ type: 'text' as const, text: `Access GRANTED to "${grant.secretName}" until ${grant.expiresAt?.toISOString()} (grant ${grant.id}).\nThe secret VALUE is not exposed here — it is used server-side within the grant window. Revoke early with secrets_revoke("${grant.id}").` }] }
                }
                return { content: [{ type: 'text' as const, text: `Access DENIED to "${args.name}": ${grant.denyReason ?? 'not permitted'}. The request was still recorded on the audit trail.` }] }
            }
            catch (err) {
                log.error({ err, projectId: mcp.projectId }, '[McpService] secrets_request failed')
                return { content: [{ type: 'text' as const, text: 'Could not process the secret access request.' }] }
            }
        }
        server.tool('secrets_request', 'Request scoped, time-boxed access to a stored secret by name. Returns an audited AUTHORIZATION (grant id + expiry), never the secret value itself — the credential is used server-side within the window. Every grant and deny is recorded on the audit trail.', SECRETS_REQUEST_SCHEMA, { title: 'Request Secret Access', readOnlyHint: false, destructiveHint: false, openWorldHint: false }, (args) => secretsRequest(args))

        const SECRETS_REVOKE_SCHEMA = {
            grantId: z.string().describe('The grant id returned by secrets_request.'),
        }
        const secretsRevoke = async (args: { grantId: string }): Promise<ToolResult> => {
            await chargeCall()
            try {
                const grant = await secretBrokerService(log).revoke({ platformId, id: args.grantId })
                if (grant === null) {
                    return { content: [{ type: 'text' as const, text: `No grant "${args.grantId}" found.` }] }
                }
                return { content: [{ type: 'text' as const, text: `Grant "${args.grantId}" is now ${grant.status}.` }] }
            }
            catch (err) {
                log.error({ err, projectId: mcp.projectId }, '[McpService] secrets_revoke failed')
                return { content: [{ type: 'text' as const, text: 'Could not revoke the grant.' }] }
            }
        }
        server.tool('secrets_revoke', 'Revoke an active secret-access grant early, before its TTL elapses. Takes the grant id from secrets_request.', SECRETS_REVOKE_SCHEMA, { title: 'Revoke Secret Access', readOnlyHint: false, destructiveHint: true, openWorldHint: false }, (args) => secretsRevoke(args))

        server.tool(
            'memory_forget',
            'Delete a previously saved memory by its ID.',
            { memoryId: z.string() },
            { title: 'Forget Memory', readOnlyHint: false, destructiveHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                await agentMemoryService(log).delete(args.memoryId as string, mcp.projectId)
                return { content: [{ type: 'text' as const, text: `Deleted memory ${args.memoryId}` }] }
            },
        )

        server.tool(
            'memory_update',
            'Update a previously saved memory with corrected content.',
            {
                memoryId: z.string(),
                content: z.string(),
                importance: z.number().optional(),
            },
            { title: 'Update Memory', readOnlyHint: false, destructiveHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                const updated = await agentMemoryService(log).update({
                    id: args.memoryId as string,
                    platformId,
                    projectId: mcp.projectId,
                    request: {
                        content: args.content as string,
                        importance: args.importance as number | undefined,
                    },
                })
                return { content: [{ type: 'text' as const, text: `Updated memory: "${updated.content}"` }] }
            },
        )

        // memory_predict — engine-only capability (no TypeORM equivalent).
        // Predictions are additionally gated + metered (memory.predictions) so
        // they never leak unmetered through the hosted MCP surface.
        server.tool(
            'memory_predict',
            'Predict what a subject is likely to do next from their recorded history. Returns pattern-projection predictions with confidence and expected timing.',
            {
                subjectKind: z.string().describe('Subject kind, e.g. "user", "patient", "contact"'),
                subjectExternalId: z.string().describe('Subject external id'),
                horizonDays: z.number().optional().describe('How far ahead to project (days)'),
                limit: z.number().optional().describe('Max predictions to return'),
                minConfidence: z.number().optional().describe('Drop predictions below this confidence (0-1)'),
            },
            { title: 'Predict Next', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                await quota.assertWithinMeterLimit({
                    platformId,
                    feature: MemoryFeature.PREDICTIONS,
                    meter: MemoryMeter.PREDICTIONS,
                    metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
                })
                const result = await memoryClient.predict(
                    {
                        subject: { kind: args.subjectKind as string, externalId: args.subjectExternalId as string },
                        horizonDays: args.horizonDays as number | undefined,
                        limit: args.limit as number | undefined,
                        minConfidence: args.minConfidence as number | undefined,
                        emitEvents: false,
                        platformId,
                        projectId: mcp.projectId,
                    },
                    { platformId, projectId: mcp.projectId },
                )
                void quota.trackUsage({
                    platformId,
                    meter: MemoryMeter.PREDICTIONS,
                    properties: { project_id: mcp.projectId },
                })
                const preds = result.predictions ?? []
                if (preds.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'No predictions available for this subject yet.' }] }
                }
                const body = preds
                    .map((p) => `  - ${p.description} (confidence ${p.confidence.toFixed(2)}${p.expectedAt ? `, expected ${p.expectedAt}` : ''})`)
                    .join('\n')
                return { content: [{ type: 'text' as const, text: `Predictions:\n${body}` }] }
            },
        )

        // memory_how_to — the reasoning layer's entry point. Procedures have
        // always been retrievable by memory_search, but only by cosine
        // similarity, competing for top-k slots with flat facts; their declared
        // `whenToUse` trigger was never read. This asks the question the
        // trigger was written to answer.
        //
        // It returns nothing when nothing applies, and the description says so
        // explicitly — a model that expects a hit every time will treat a weak
        // match as guidance, which is the exact failure the engine-side
        // threshold exists to prevent.

        // memory_record_trace — the entry point of the reasoning loop.
        //
        // memory_how_to READS procedures; nothing wrote the traces they are
        // induced from, so the loop had a working middle and end with no
        // beginning. This is the beginning.
        //
        // The description leans hard on the verified tri-state because that is
        // the field an LLM is most likely to get helpfully wrong: asked whether
        // its own answer was correct, a model tends to say yes. Induction turns
        // exemplars into method that is later injected as proven, so an
        // optimistic `true` manufactures authority out of self-assessment.
        server.tool(
            'memory_record_trace',
            'Record how you worked through a task — the question, your ordered steps (with any tools used), the answer, and CRUCIALLY whether it turned out to be right. Call this after finishing a non-trivial task. Enough traces of the same shape become a reusable procedure that future work can follow. Set `verified` ONLY if something actually checked the answer (tests passed, a human confirmed, output matched a known result) and say what checked it in `verification`. If nothing verified it, OMIT `verified` entirely — do not guess, and do not mark your own answer correct because it seemed right. Unverified traces are still worth recording; they are simply never generalised into method.',
            {
                question: z.string().describe('The task or question you worked on, in plain words'),
                steps: z.array(z.object({
                    text: z.string().describe('What you did at this step'),
                    tool: z.string().optional().describe('Tool used at this step, if any'),
                    result: z.string().optional().describe('Brief outcome of the step'),
                })).describe('Your ordered reasoning steps'),
                answer: z.string().optional().describe('The answer or outcome you reached'),
                verified: z.boolean().optional().describe('TRUE only if something actually checked the answer. FALSE only if it was checked and found wrong (kept as a counterexample). OMIT if nothing checked it — the common case, and not a failure.'),
                verification: z.string().optional().describe('What did the checking, e.g. "tests passed", "human confirmed", "matched expected output"'),
                evidenceMemoryIds: z.array(z.string()).optional().describe('Memory ids your reasoning relied on'),
            },
            { title: 'Record Reasoning Trace', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
            async (args) => {
                await chargeCall()
                try {
                    const result = await memoryClient.recordTrace(
                        {
                            question: args.question as string,
                            steps: (args.steps ?? []) as { text: string, tool?: string, result?: string }[],
                            answer: args.answer as string | undefined,
                            // Passed through exactly as given: undefined stays
                            // undefined. Defaulting either way would assert
                            // something the caller did not.
                            verified: args.verified as boolean | undefined,
                            verification: args.verification as string | undefined,
                            evidenceMemoryIds: (args.evidenceMemoryIds ?? []) as string[],
                            platformId,
                            projectId: mcp.projectId,
                        },
                        { platformId, projectId: mcp.projectId },
                    )
                    const status = args.verified === true
                        ? 'recorded as a verified exemplar — it can be induced into a procedure'
                        : args.verified === false
                            ? 'recorded as a counterexample — it will warn against this approach'
                            : 'recorded, but unverified, so it will not be generalised into method'
                    return { content: [{ type: 'text' as const, text: `Trace ${status}. (${result.traceId})` }] }
                }
                catch (err) {
                    // Recording a trace is a side effect of finishing work, not
                    // the work itself — a failure here must not derail the turn.
                    log.error({ err, projectId: mcp.projectId }, '[McpService] memory_record_trace failed')
                    return { content: [{ type: 'text' as const, text: 'Could not record that trace right now — continuing without it.' }] }
                }
            },
        )

        server.tool(
            'memory_how_to',
            'Find the established procedure for a task — how this job is actually done here, as ordered steps with pitfalls. Call this BEFORE working out an approach yourself: if a proven method exists, replaying it beats re-deriving it. Returns nothing when no procedure applies, which is normal and means "no established method — use your own judgment", NOT "try the closest one".',
            {
                task: z.string().describe('The task or problem at hand, in plain words (e.g. "the QA deploy is serving a stale image")'),
                minScore: z.number().optional().describe('Match threshold 0-1. Default 0.25. Raise it to only accept strong matches.'),
                maxMatches: z.number().optional().describe('Max procedures to return. Default 3.'),
            },
            { title: 'How Do We Do This', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                const result = await memoryClient.matchProcedures(
                    {
                        task: args.task as string,
                        minScore: args.minScore as number | undefined,
                        maxMatches: args.maxMatches as number | undefined,
                        platformId,
                        projectId: mcp.projectId,
                    },
                    { platformId, projectId: mcp.projectId },
                )
                return { content: [{ type: 'text' as const, text: formatProcedureMatches(result) }] }
            },
        )

        // memory_build_context — engine-only. Token-budgeted context bundle
        // (profile + patterns + predictions + memories) for an LLM prompt.
        server.tool(
            'memory_build_context',
            'Assemble a token-budgeted context bundle for a subject — profile, patterns, predictions, and the most relevant memories — ready to prepend to an LLM prompt.',
            {
                subjectKind: z.string().describe('Subject kind, e.g. "user", "patient"'),
                subjectExternalId: z.string().describe('Subject external id'),
                maxTokens: z.number().optional().describe('Token budget for the bundle'),
                memoryLimit: z.number().optional(),
                predictionLimit: z.number().optional(),
            },
            { title: 'Build Context', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                const result = await memoryClient.buildContext(
                    {
                        subject: { kind: args.subjectKind as string, externalId: args.subjectExternalId as string },
                        include: [],
                        maxTokens: args.maxTokens as number | undefined,
                        memoryLimit: args.memoryLimit as number | undefined,
                        predictionLimit: args.predictionLimit as number | undefined,
                        excludeCategories: [],
                        platformId,
                        projectId: mcp.projectId,
                    },
                    { platformId, projectId: mcp.projectId },
                )
                const bundle = {
                    subject: result.subject
                        ? { kind: result.subject.kind, externalId: result.subject.externalId }
                        : { kind: args.subjectKind, externalId: args.subjectExternalId },
                    profile: result.profile
                        ? { rfmSegment: result.profile.rfmSegment ?? null, cadenceSummary: result.profile.cadenceSummary ?? null }
                        : null,
                    patternCount: result.patterns.length,
                    predictions: result.predictions.map((p) => ({ description: p.description, confidence: p.confidence, expectedAt: p.expectedAt ?? null })),
                    memories: result.memories.map((m) => ({ id: m.id, type: m.type, content: m.content, importance: m.importance })),
                }
                return { content: [{ type: 'text' as const, text: JSON.stringify(bundle, null, 2) }] }
            },
        )

        // Health vertical — biological age + condition prediction + cohort
        // outcomes. Screening indicators with provenance, NOT a diagnosis.
        // Requires the @thinkfleet/pack-healthcare pack.
        const healthTenant = { platformId: project.platformId, projectId: mcp.projectId }
        server.tool(
            'health_profile',
            'Estimate a subject\'s biological ("health") age and predict conditions from their recorded biomarkers, demographics, and ICD-10 diagnoses in memory. Returns a health-age estimate (vs chronological), predicted conditions (biomarkers trending toward / above clinical thresholds), and latest labs. Screening indicators, NOT a medical diagnosis.',
            {
                subjectKind: z.string().describe('Subject kind, e.g. "patient" or "contact"'),
                subjectExternalId: z.string().describe('Subject external id'),
            },
            { title: 'Health Profile', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                const subject = { kind: args.subjectKind as string, externalId: args.subjectExternalId as string }
                const p = await memoryClient.getHealthProfile(
                    { subject, platformId: project.platformId, projectId: mcp.projectId },
                    healthTenant,
                )
                const lines: string[] = []
                if (p.biologicalAge) {
                    const b = p.biologicalAge
                    lines.push(`Biological age: ${b.biologicalAgeYears} (chronological ${b.chronologicalAgeYears}, ${b.deltaYears >= 0 ? '+' : ''}${b.deltaYears}y; ${b.method}, confidence ${b.confidence.toFixed(2)})`)
                }
                if (p.predictedConditions.length > 0) {
                    lines.push('Predicted conditions:')
                    for (const c of p.predictedConditions) {
                        lines.push(`  - ${c.label} (confidence ${c.confidence.toFixed(2)})${c.projectedOnsetAt ? `, projected ~${c.projectedOnsetAt.slice(0, 10)}` : ''}: ${c.rationale}`)
                    }
                }
                if (p.diagnosedConditions.length > 0) lines.push(`Diagnosed (ICD-10): ${p.diagnosedConditions.join(', ')}`)
                if (lines.length === 0) lines.push('No health signals on record for this subject yet.')
                lines.push(`\n_${p.disclaimer}_`)
                return { content: [{ type: 'text' as const, text: lines.join('\n') }] }
            },
        )

        server.tool(
            'health_cohort_risk',
            'Cohort outcomes for a subject — condition prevalence among the patients most similar by baseline features (age, sex, BMI, biomarkers). Answers "of patients like this one, X% have condition Y". Aggregate, de-identified base rates. NOT a diagnosis.',
            {
                subjectKind: z.string().describe('Subject kind, e.g. "patient"'),
                subjectExternalId: z.string().describe('Subject external id'),
                k: z.number().optional().describe('Cohort size (nearest patients), default 25'),
            },
            { title: 'Cohort Health Risk', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall()
                const subject = { kind: args.subjectKind as string, externalId: args.subjectExternalId as string }
                const r = await memoryClient.getCohortHealthRisk(
                    { subject, k: args.k as number | undefined, platformId: project.platformId, projectId: mcp.projectId },
                    healthTenant,
                )
                if (r.risks.length === 0) {
                    return { content: [{ type: 'text' as const, text: `No cohort base rate available (cohort size ${r.cohortSize}, population ${r.populationSize}). Need more similar patients with health data.\n\n_${r.disclaimer}_` }] }
                }
                const body = r.risks
                    .map((x) => `  - ${x.condition}: ${(x.cohortPrevalence * 100).toFixed(0)}% of ${x.cohortSize} similar patients (confidence ${x.confidence.toFixed(2)})`)
                    .join('\n')
                return { content: [{ type: 'text' as const, text: `Cohort condition prevalence (population ${r.populationSize}):\n${body}\n\n_${r.disclaimer}_` }] }
            },
        )

        // memory_create_brain — the EASY on-ramp to the marketplace. Wrap THIS
        // project's memory as a brain in one call: pass a slug + name + domain and
        // the tool auto-fills the Brain Card's coverage (subjects / facts / the
        // induced reasoning layer, counted from the project) and a minimal
        // provenance stub. Creation only — the brain is born DRAFT + PRIVATE;
        // publishing and pricing stay deliberate, separate steps.
        //
        // WRITE_BRAIN gating: the REST /brains routes enforce Permission.WRITE_BRAIN
        // via a project principal (brain-controller's BrainWriteSecurity). This
        // hosted MCP surface has NO such principal — it self-authenticates with the
        // project's MCP bearer token (mcp-server-controller /http), which is the
        // project's all-or-nothing WRITE credential: the very same token already
        // writes memory through memory_observe/forget/update with no per-permission
        // check. There is therefore no role to test WRITE_BRAIN against here, so
        // (exactly as the fallback contract allows) the gate IS the token, and the
        // write is hard-scoped to the caller's OWN project (mcp.projectId) — a brain
        // can never be created in another project. Failures (e.g. a duplicate
        // externalId) come back as clean MCP text, not a 500.
        server.tool(
            'memory_create_brain',
            'Create a brain from THIS project\'s memory — the easy way to package your memory as a sellable/consumable unit on the Mesh. Pass a stable slug (externalId), a name, and a domain; coverage (subjects, facts, reasoning layer) is computed for you and a provenance stub is filled in. The brain is created as a DRAFT + PRIVATE and is NOT published. Publish and price it as separate steps.',
            {
                externalId: z.string().describe('Stable slug the Router addresses the brain by, e.g. "my-support-playbook". Unique per project.'),
                name: z.string().describe('Human-readable brain name'),
                domain: z.string().optional().describe('Domain the brain covers, e.g. "finance", "healthcare". Required before it can be published PUBLIC.'),
                version: z.string().optional().describe('Semantic version (default "1.0.0")'),
                visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional().describe('Default PRIVATE. A brain is only consumable once separately PUBLISHED.'),
            },
            { title: 'Create Brain', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
            async (args) => {
                await chargeCall()
                try {
                    // Coverage is computed from the caller's OWN memory, so the card
                    // honestly advertises what the brain contains — same shape a
                    // seeded brain writes (seed-brain.ts).
                    const coverage = await agentMemoryService(log).computeBrainCoverage({
                        platformId,
                        projectId: mcp.projectId,
                    })
                    const request: CreateBrainRequest = {
                        externalId: args.externalId as string,
                        name: args.name as string,
                        domain: args.domain as string | undefined,
                        version: (args.version as string | undefined) ?? '1.0.0',
                        visibility: (args.visibility as BrainVisibility | undefined) ?? BrainVisibility.PRIVATE,
                        card: {
                            // A minimal, honest provenance stub: the facts came from this
                            // project's own memory. Publishing PUBLIC later requires a real
                            // licensed source (assertPublishable), which the owner supplies then.
                            provenance: [{ source: `project:${mcp.projectId}`, license: 'proprietary' }],
                            coverage: {
                                subjects: coverage.subjects,
                                facts: coverage.facts,
                                reasoning: coverage.reasoning,
                                freshness: new Date().toISOString(),
                            },
                        },
                    }
                    const brain = await brainService(log).create({ projectId: mcp.projectId, request })
                    return { content: [{ type: 'text' as const, text: `Created brain "${brain.name}" (id: ${brain.id}, externalId: ${brain.externalId}, status: ${brain.status}, visibility: ${brain.visibility}). Coverage: ${coverage.facts} facts, ${coverage.subjects} subjects, ${coverage.reasoning.total} reasoning items. Not published — publish it separately when ready.` }] }
                }
                catch (err) {
                    const message = err instanceof Error ? err.message : String(err)
                    return { content: [{ type: 'text' as const, text: `Could not create brain: ${message}` }] }
                }
            },
        )

        const cleanup = async (): Promise<void> => {
            for (const client of externalClients) {
                try {
                    await client.close()
                }
                catch (err) {
                    log.warn({ err }, '[McpService] Failed to close external MCP client')
                }
            }
        }

        return { server, cleanup }
    },

    // Hosted MCP surface for CONSUMING a published brain (MR-11). Read-only
    // Brain Interface v1 (search/recall/predict/build_context) bound to the
    // brain's backing tenant; the caller is gated on MESH_ROUTER and every
    // tools/call is metered as one mesh_router_call tagged with the brain id.
    // A sold brain is read-only — observe/forget/update are not exposed here.
    buildBrainServer: async ({ callerProjectId, callerPlatformId, brainId, brainExternalId, sellerProjectId, predictEnabled, behaviorsEnabled, brainIsPaid, answerToolRefs, tenant }: BuildBrainServerRequest): Promise<{ server: McpServer, cleanup: () => Promise<void> }> => {
        const server = new McpServer({
            name: `memmesh-brain:${brainExternalId}`,
            version: '0.1.0',
        })

        const quota = memoryQuotaService(log)

        // NOTE: consuming a brain is deliberately NOT gated on `memory.mesh_router`.
        //
        // That feature is the SaaS entitlement to run YOUR OWN hosted Router over
        // YOUR OWN memory (see buildServer). Buying access to someone else's brain
        // is a marketplace transaction governed by the buyer's terms with the
        // SELLER — enforced upstream in brainService.resolveForConsumption as an
        // active purchase (or a per-brain Lago entitlement).
        //
        // Requiring a MemMesh subscription here would mean a buyer who has paid a
        // seller in full still can't use what they bought. Not our call to make.

        const isOwnCall = callerProjectId === sellerProjectId

        // Every brain tools/call does two independent things:
        //  - meters the BUYER (Lago, best-effort telemetry → their invoice), and
        //  - credits the SELLER (our own durable ledger → their payout).
        // These are separate on purpose: a dropped Lago event costs us a little
        // revenue, a dropped ledger row shorts a person. See brain-usage.service.
        const chargeCall = async (op?: InferenceOp): Promise<void> => {
            // The brain_calls bundle is a FAIR-USE cap on FREE brains, where
            // nobody is paying and the seller eats the inference. On a PAID brain
            // the buyer has agreed per-call terms with the seller — capping them
            // by their own MemMesh plan would throttle a transaction we take a cut
            // of, and block a customer who is paid up. So: meter always (analytics
            // + invoice), enforce the limit only when the brain is free.
            if (!brainIsPaid) {
                await quota.assertWithinMeterLimit({
                    platformId: callerPlatformId,
                    feature: MemoryFeature.BRAIN_CALLS,
                    meter: MemoryMeter.BRAIN_CALLS,
                    metric: PlatformUsageMetric.MEMORY_BRAIN_CALLS,
                })
            }
            void quota.trackUsage({
                platformId: callerPlatformId,
                meter: MemoryMeter.BRAIN_CALLS,
                properties: { project_id: callerProjectId, brain_id: brainExternalId },
            })

            // Model spend is charged to the SELLER — it is their brain, their
            // store, their COGS. On a PAID brain we do NOT cap them (enforce:
            // false): buyers have paid for access and their service must not
            // depend on a stranger's plan tier. We record the units instead and
            // net the cost off the seller's payout at settlement. On a FREE brain
            // nobody is paying, so their own bundle bounds it.
            const units = isNil(op) ? 0 : await quota.chargeInference({
                platformId: tenant.platformId,
                op,
                enforce: !brainIsPaid,
                properties: { project_id: tenant.projectId, brain_id: brainExternalId },
            })

            // A seller testing their own brain must not bill themselves revenue.
            if (!isOwnCall) {
                await brainUsageService(log).recordCall({
                    brainId,
                    sellerProjectId,
                    buyerProjectId: callerProjectId,
                    inferenceUnits: units,
                })
            }
        }

        /**
         * Meter the SELLER for LLM-backed work their brain performs.
         *
         * Two different parties are paying for two different things on the same
         * call, and conflating them is how a marketplace loses money:
         *
         *   buyer  → pays the SELLER a per-call price (brain_call_ledger), and
         *            is gated on their own brain_calls bundle.
         *   seller → pays US for the inference their brain just burned. A
         *            prediction runs the engine's LLM/reranker over the SELLER's
         *            store, on the SELLER's tenant — so it meters against their
         *            MemMesh subscription, exactly like a prediction they ran
         *            themselves. That is their COGS, and it's why they charge.
         *
         * This also enforces the seller's plan: if they're out of prediction
         * quota, their brain stops predicting. Returns an MCP error payload when
         * blocked (rather than throwing) so a buyer gets a clean, non-leaky
         * message instead of a 500 — the buyer must never learn the seller's
         * plan internals.
         */
        const chargeSellerInference = async (): Promise<{ content: { type: 'text', text: string }[] } | null> => {
            // A PAID brain must NEVER go dark because of the seller's plan tier.
            //
            // Buyers have paid for access; their quality of service cannot depend
            // on a third party's subscription. Capping a paid brain against the
            // seller's bundle would mean a buyer's $49/mo brain silently stops
            // working mid-month because someone they've never met is on Free.
            //
            // Instead: the seller is EARNING on these calls, so they can afford
            // the inference. We serve it, count it, and net the cost off their
            // payout at settlement (settlement.service + inferenceCostCentsFor).
            // The platform is made whole, the brain stays up, and the seller can't
            // be bankrupted by success — the `minPricePerCallMicros` floor
            // guarantees the revenue covers the COGS.
            if (!brainIsPaid) {
                // A FREE brain is a donation: nobody is paying, so the seller's own
                // bundle is what bounds it. When they run out, it degrades — which
                // is correct, and is the natural pressure to price it or upgrade.
                try {
                    await quota.assertWithinMeterLimit({
                        platformId: tenant.platformId,      // the SELLER
                        feature: MemoryFeature.PREDICTIONS,
                        meter: MemoryMeter.PREDICTIONS,
                        metric: PlatformUsageMetric.MEMORY_PREDICTIONS,
                    })
                }
                catch (err) {
                    log.warn(
                        { err, sellerPlatformId: tenant.platformId, brainExternalId },
                        'Free-brain prediction blocked — seller is over their plan limit',
                    )
                    return {
                        content: [{
                            type: 'text' as const,
                            // Never leak the seller's plan or billing state to a buyer.
                            text: 'Prediction is temporarily unavailable for this brain. Try search or recall instead.',
                        }],
                    }
                }
            }

            // Metered either way — this is what the seller's invoice (free brains)
            // and the payout cost-netting (paid brains) are both computed from.
            void quota.trackUsage({
                platformId: tenant.platformId,
                meter: MemoryMeter.PREDICTIONS,
                // Tagged so a seller can see WHICH brain is burning their inference.
                properties: { project_id: tenant.projectId, brain_id: brainExternalId },
            })
            return null
        }

        server.tool(
            'memory_search',
            'Search this brain for relevant facts. Returns ranked memories with importance and similarity.',
            {
                query: z.string().describe('Natural language search query'),
                limit: z.number().optional().describe(
                    'How many memories to return. Defaults to this project\'s setting (50). '
                    + 'Raise it for multi-hop questions; lower it to spend fewer tokens.'),
            },
            { title: 'Search Brain', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.SEARCH)
                const results = await agentMemoryService(log).search({
                    projectId: tenant.projectId,
                    platformId: tenant.platformId,
                    query: args.query as string,
                    limit: args.limit as number | undefined,
                    // Brain isolation: scope the consumer read to THIS brain only.
                    // Without this, a key entitled to one brain reads every brain
                    // in the seller's project + untagged workspace memory.
                    brainId,
                })
                if (results.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'No relevant memories found in this brain.' }] }
                }
                const formatted = results.map((r, i) =>
                    `[${i + 1}] (${r.type}, importance: ${r.importance ?? 5}, similarity: ${(r.similarity ?? 0).toFixed(3)})\n${labelDates(r.content)}${r.category ? ` [${r.category}]` : ''}`,
                ).join('\n\n')
                return { content: [{ type: 'text' as const, text: `## ${brainExternalId}\n\n${formatted}` }] }
            },
        )
        // memory_recall — alias of memory_search (engine recall is served via search).
        server.tool(
            'memory_recall',
            'Alias of memory_search. Recall relevant context from this brain.',
            {
                query: z.string().describe('Natural language search query'),
                limit: z.number().optional().describe(
                    'How many memories to return. Defaults to this project\'s setting (50). '
                    + 'Raise it for multi-hop questions; lower it to spend fewer tokens.'),
            },
            { title: 'Recall from Brain', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.SEARCH)
                const results = await agentMemoryService(log).search({
                    projectId: tenant.projectId,
                    platformId: tenant.platformId,
                    query: args.query as string,
                    limit: args.limit as number | undefined,
                    // Brain isolation: scope the consumer read to THIS brain only.
                    // Without this, a key entitled to one brain reads every brain
                    // in the seller's project + untagged workspace memory.
                    brainId,
                })
                if (results.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'No relevant memories found in this brain.' }] }
                }
                const formatted = results.map((r, i) =>
                    `[${i + 1}] (${r.type}, importance: ${r.importance ?? 5})\n${labelDates(r.content)}`,
                ).join('\n\n')
                return { content: [{ type: 'text' as const, text: `## ${brainExternalId}\n\n${formatted}` }] }
            },
        )
        // memory_answer — retrieve, then let the brain's activated capability
        // tools answer DETERMINISTICALLY when they apply (exact figures, yoy
        // direction: $0, no LLM, no hallucinated number). If every tool abstains,
        // fall back to returning the supporting facts for the caller's LLM tail.
        server.tool(
            'memory_answer',
            'Answer a question from this brain. Returns a deterministic answer when a tool applies (exact lookups/comparisons), otherwise the supporting facts for you to answer from.',
            {
                question: z.string().describe('The question to answer from this brain'),
                limit: z.number().optional().describe(
                    'How many supporting memories to consider. Defaults to this project\'s setting (50).'),
            },
            { title: 'Answer from Brain', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.SEARCH)
                const question = args.question as string
                const results = await agentMemoryService(log).search({
                    projectId: tenant.projectId,
                    platformId: tenant.platformId,
                    query: question,
                    limit: args.limit as number | undefined,
                    brainId, // brain isolation (Tier 1)
                })
                const contexts = results.map((r) => r.content)
                // Use the brain's activated answer tools; if none configured, every
                // answer tool is eligible (each self-gates via applies()).
                const refs = answerToolRefs != null && answerToolRefs.length > 0
                    ? answerToolRefs
                    : defaultCapabilityRegistry.listByKind(CapabilityKind.ANSWER).map((d) => d.ref)
                const deterministic = defaultCapabilityRegistry.answer(refs, { question, contexts })
                if (deterministic != null) {
                    const evidence = deterministic.evidence.length > 0
                        ? `\n\nEvidence:\n${deterministic.evidence.map((e) => `- ${e}`).join('\n')}`
                        : ''
                    return { content: [{ type: 'text' as const, text: `## ${brainExternalId}\n\n${deterministic.answer}\n\n_answered by ${deterministic.ref} — deterministic, $0 (no LLM)_${evidence}` }] }
                }
                // Abstained → hand back the facts so the caller's model answers.
                if (results.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'No relevant memories found in this brain.' }] }
                }
                const formatted = results.map((r, i) =>
                    `[${i + 1}] (${r.type}, importance: ${r.importance ?? 5})\n${labelDates(r.content)}`,
                ).join('\n\n')
                return { content: [{ type: 'text' as const, text: `## ${brainExternalId}\n\n${formatted}` }] }
            },
        )

        // predict is an OPTIONAL tool a brain declares on its Brain Card (§13.2).
        // A seller who doesn't want to expose it — or doesn't want to pay for the
        // inference it burns — simply doesn't get it registered.
        if (predictEnabled !== false) {
            server.tool(
                'memory_predict',
                'Predict what a subject is likely to do next from this brain\'s history.',
                {
                    subjectKind: z.string().describe('Subject kind, e.g. "user", "patient"'),
                    subjectExternalId: z.string().describe('Subject external id'),
                    eventType: z.string().optional().describe('Predict the probability of THIS specific event within the horizon (e.g. "purchase", "churn", "no_show"). Returns a calibrated probability + 95% interval, or an honest abstention if there is not enough history. Omit for the subject\'s general upcoming-pattern predictions.'),
                    horizonDays: z.number().optional(),
                    limit: z.number().optional(),
                    minConfidence: z.number().optional(),
                },
                { title: 'Predict from Brain', readOnlyHint: true, openWorldHint: false },
                async (args) => {
                    await chargeCall(InferenceOp.PREDICT)
                    // The buyer pays the SELLER for the call; the seller pays US
                    // for the inference it costs. See chargeSellerInference.
                    const blocked = await chargeSellerInference()
                    if (blocked) return blocked
                    const result = await memoryClient.predict(
                        {
                            subject: { kind: args.subjectKind as string, externalId: args.subjectExternalId as string },
                            // Declarative target: predict P(this event) within the
                            // horizon — calibrated, with an interval. Omitted → the
                            // subject's general upcoming-pattern predictions.
                            target: args.eventType
                                ? { kind: 'event_occurrence', eventType: args.eventType as string }
                                : undefined,
                            horizonDays: args.horizonDays as number | undefined,
                            limit: args.limit as number | undefined,
                            minConfidence: args.minConfidence as number | undefined,
                            emitEvents: false,
                            platformId: tenant.platformId,
                            projectId: tenant.projectId,
                            // Brain scope (honored once the engine scopes pattern
                            // reads by brain; carried now so the wiring is complete).
                            brainId,
                        },
                        { platformId: tenant.platformId, projectId: tenant.projectId },
                    )

                    // v2 target prediction — surface the calibrated probability, its
                    // 95% interval, an HONEST abstention, and the evidence behind it
                    // (verifiability an agent can act on), not a bare number.
                    const tp = result.targetPrediction
                    if (args.eventType && tp) {
                        const event = args.eventType as string
                        if (tp.abstained) {
                            return { content: [{ type: 'text' as const, text: `Not enough signal to predict "${event}" for this subject — ${tp.abstentionReason || 'insufficient history'}. Abstained rather than guess.` }] }
                        }
                        const asPct = (v: number) => `${Math.round(v * 100)}%`
                        const horizon = (args.horizonDays as number | undefined) ?? 30
                        const evidence = (tp.evidenceMemoryIds ?? []).slice(0, 10)
                        const lines = [
                            `P(${event} within ${horizon}d) = ${asPct(tp.probability)} (95% CI ${asPct(tp.probabilityLower)}–${asPct(tp.probabilityUpper)})`,
                            tp.explanation ? `Basis: ${tp.explanation}` : '',
                            evidence.length ? `Evidence (${evidence.length}): ${evidence.join(', ')}` : '',
                        ].filter(Boolean)
                        return { content: [{ type: 'text' as const, text: lines.join('\n') }] }
                    }

                    const preds = result.predictions ?? []
                    if (preds.length === 0) {
                        return { content: [{ type: 'text' as const, text: 'No predictions available for this subject in this brain.' }] }
                    }
                    const body = preds
                        .map((p) => `  - ${p.description} (confidence ${p.confidence.toFixed(2)}${p.expectedAt ? `, expected ${p.expectedAt}` : ''})`)
                        .join('\n')
                    return { content: [{ type: 'text' as const, text: `Predictions:\n${body}` }] }
                },
            )
        }

        // behaviors is an OPTIONAL tool a brain declares (behaviorsEnabled).
        // Defaults OFF — a brain opts in to exposing emergent-behavior discovery.
        if (behaviorsEnabled === true) {
            server.tool(
                'memory_behaviors',
                'Discover emergent behavior patterns (cohorts) across this brain\'s subjects.',
                {
                    simThreshold: z.number().optional(),
                    minClusterSize: z.number().optional(),
                    maxMembers: z.number().optional(),
                },
                { title: 'Discover Behaviors', readOnlyHint: true, openWorldHint: false },
                async () => {
                    await chargeCall(InferenceOp.DISCOVER_BEHAVIORS)
                    const blocked = await chargeSellerInference()
                    if (blocked) return blocked
                    const result = await memoryClient.discoverBehaviors(
                        {
                            platformId: tenant.platformId,
                            projectId: tenant.projectId,
                            promote: false,
                            // Brain scope (honored once the engine scopes pattern
                            // reads by brain; carried now so the wiring is complete).
                            brainId,
                        },
                        { platformId: tenant.platformId, projectId: tenant.projectId },
                    )
                    const behaviors = result.behaviors ?? []
                    if (behaviors.length === 0) {
                        return { content: [{ type: 'text' as const, text: 'No emergent behaviors discovered in this brain.' }] }
                    }
                    const body = behaviors
                        .map((b) => `  - ${b.label} (prevalence ${b.prevalence.toFixed(2)}, stability ${b.stability.toFixed(2)})`)
                        .join('\n')
                    return { content: [{ type: 'text' as const, text: `Behaviors:\n${body}` }] }
                },
            )
        }

        // memory_how_to on a brain. Unlike behaviors this is NOT behind an
        // opt-in flag: a brain's procedures are the reasoning it was bought
        // for, and hiding them by default would make a reasoning brain arrive
        // switched off. (If a seller ever needs to withhold them, that wants a
        // BrainCard flag mirroring behaviorsEnabled — deliberately not added
        // here rather than guessed at.)
        server.tool(
            'memory_how_to',
            'Find this brain\'s established procedure for a task — how the job is actually done, as ordered steps with pitfalls. Call it BEFORE working out an approach yourself. Returns nothing when no procedure applies, which is normal and means "this brain has no established method for that", NOT "use the closest one".',
            {
                task: z.string().describe('The task or problem at hand, in plain words'),
                minScore: z.number().optional().describe('Match threshold 0-1. Default 0.25.'),
                maxMatches: z.number().optional().describe('Max procedures to return. Default 3.'),
            },
            { title: 'How Do We Do This', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.MATCH_PROCEDURES)
                const blocked = await chargeSellerInference()
                if (blocked) return blocked
                const result = await memoryClient.matchProcedures(
                    {
                        task: args.task as string,
                        minScore: args.minScore as number | undefined,
                        maxMatches: args.maxMatches as number | undefined,
                        platformId: tenant.platformId,
                        projectId: tenant.projectId,
                        // Brain-scoped: a bought brain answers with ITS methods,
                        // never the buyer's own.
                        brainId,
                    },
                    { platformId: tenant.platformId, projectId: tenant.projectId },
                )
                return { content: [{ type: 'text' as const, text: formatProcedureMatches(result) }] }
            },
        )

        server.tool(
            'memory_build_context',
            'Assemble a token-budgeted context bundle for a subject from this brain.',
            {
                subjectKind: z.string().describe('Subject kind'),
                subjectExternalId: z.string().describe('Subject external id'),
                maxTokens: z.number().optional(),
                memoryLimit: z.number().optional(),
                predictionLimit: z.number().optional(),
            },
            { title: 'Build Context from Brain', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.BUILD_CONTEXT)
                const result = await memoryClient.buildContext(
                    {
                        subject: { kind: args.subjectKind as string, externalId: args.subjectExternalId as string },
                        include: [],
                        maxTokens: args.maxTokens as number | undefined,
                        memoryLimit: args.memoryLimit as number | undefined,
                        predictionLimit: args.predictionLimit as number | undefined,
                        excludeCategories: [],
                        platformId: tenant.platformId,
                        projectId: tenant.projectId,
                    },
                    { platformId: tenant.platformId, projectId: tenant.projectId },
                )
                const bundle = {
                    subject: result.subject
                        ? { kind: result.subject.kind, externalId: result.subject.externalId }
                        : { kind: args.subjectKind, externalId: args.subjectExternalId },
                    patternCount: result.patterns.length,
                    predictions: result.predictions.map((p) => ({ description: p.description, confidence: p.confidence, expectedAt: p.expectedAt ?? null })),
                    memories: result.memories.map((m) => ({ id: m.id, type: m.type, content: m.content, importance: m.importance })),
                }
                return { content: [{ type: 'text' as const, text: JSON.stringify(bundle, null, 2) }] }
            },
        )

        server.tool(
            'memory_context',
            'Assemble everything worth knowing for the conversation in progress, within a token budget. '
            + 'Prefer this over memory_search when you want CONTEXT rather than an answer: it derives the query, '
            + 'ranks, and fits the result to the budget in one call.',
            {
                conversation: z.string().describe('The conversation so far, or its most recent turns.'),
                intent: z.string().optional().describe('What you are about to do. Weighted ahead of the conversation.'),
                tokenBudget: z.number().optional().describe('Max tokens for the assembled block. Default 1200.'),
                limit: z.number().optional().describe('Candidate pool before budgeting. Default 25.'),
                excludeCategories: z.array(z.string()).optional().describe('Categories to withhold from this query.'),
            },
            { title: 'Build Context from Conversation', readOnlyHint: true, openWorldHint: false },
            async (args) => {
                await chargeCall(InferenceOp.BUILD_CONTEXT)
                const bundle = await buildConversationContext(log, {
                    platformId: tenant.platformId,
                    projectId: tenant.projectId,
                    conversation: args.conversation as string,
                    intent: args.intent as string | undefined,
                    tokenBudget: args.tokenBudget as number | undefined,
                    limit: args.limit as number | undefined,
                    excludeCategories: args.excludeCategories as string[] | undefined,
                    // Brain-scoped, like every other tool on this server: a key
                    // entitled to brain A must not assemble context out of B.
                    brainId,
                    // And row-scoped within it. A service key acts for the
                    // project rather than for a person, so it holds the
                    // project audience and no user identity — which is exactly
                    // what `readableAudiences` returns for one.
                    audience: readableAudiences({
                        id: tenant.platformId,
                        type: PrincipalType.SERVICE,
                        projectId: tenant.projectId,
                    }),
                })
                if (bundle.context == null) {
                    // Definitive, not apologetic. An empty result has to read as
                    // a COMPLETE answer or the model retries with looser wording
                    // until something comes back — the same failure the empty
                    // procedure-match case above is written to avoid.
                    return { content: [{ type: 'text' as const, text: 'No stored context applies to this conversation yet.' }] }
                }
                // The budget line is FOR the model: it cannot tell from the block
                // alone whether it is seeing everything or a budgeted slice.
                const footer = `\n\n(${bundle.memoryIds.length} memories, ~${bundle.tokensEstimate}/${bundle.tokenBudget} tokens`
                    + (bundle.droppedForBudget > 0 ? `, ${bundle.droppedForBudget} dropped for budget` : '')
                    + ')'
                return { content: [{ type: 'text' as const, text: bundle.context + footer }] }
            },
        )

        const cleanup = async (): Promise<void> => {}
        return { server, cleanup }
    },

    // The FEDERATION ROUTER (MR-16). One MeshKey, one `memory_search`, fanned
    // across EVERY brain the key is entitled to (owned + purchased + pinned
    // public), merged and re-ranked into a single context with per-brain
    // provenance. Read-only: search/recall only — a federated query never writes.
    //
    // Billing is two separate things per call:
    //   - the BUYER is metered ONE mesh_router_call (buildServer's own-router
    //     meter), regardless of how many brains answer — the road, not the door.
    //   - each PURCHASED brain that CONTRIBUTED a hit credits its SELLER, exactly
    //     like buildBrainServer: chargeInference against the seller tenant, then a
    //     brain_call_ledger row. Owned brains are isOwnCall (never self-credited);
    //     pinned FREE public brains earn nothing, so they are not credited here.
    buildRouterServer: async ({ buyer, brains }: BuildRouterServerRequest): Promise<{ server: McpServer, cleanup: () => Promise<void> }> => {
        const server = new McpServer({
            name: 'memmesh-router',
            version: '0.1.0',
        })

        const quota = memoryQuotaService(log)
        type ToolResult = { content: Array<{ type: 'text', text: string }> }

        // Meter ONE mesh_router_call for the caller per query — mirrors
        // buildServer's own-memory router metering (monetise the road, not the
        // door). Gated on the buyer's MESH_ROUTER bundle, tracked to their meter.
        const meterRouterCall = async (): Promise<void> => {
            await quota.assertWithinMeterLimit({
                platformId: buyer.platformId,
                feature: MemoryFeature.MESH_ROUTER,
                meter: MemoryMeter.MESH_ROUTER_CALLS,
                metric: PlatformUsageMetric.MEMORY_MESH_ROUTER_CALLS,
            })
            void quota.trackUsage({
                platformId: buyer.platformId,
                meter: MemoryMeter.MESH_ROUTER_CALLS,
                properties: { project_id: buyer.projectId },
            })
        }

        /**
         * Output shape for a federated search.
         *
         * `prose` is the human/agent-readable page every MCP client has always
         * received. `chatgpt` is the strict `{results:[{id,title,url}]}` JSON
         * that ChatGPT's research mode requires from a tool literally named
         * `search` — it pairs with `fetch` below, which resolves an id back to
         * full text. Same retrieval, same metering; only the rendering differs.
         */
        type SearchShape = 'prose' | 'chatgpt'
        const emptyResults = (shape: SearchShape, prose: string): ToolResult =>
            shape === 'chatgpt'
                ? { content: [{ type: 'text' as const, text: JSON.stringify({ results: [] }) }] }
                : { content: [{ type: 'text' as const, text: prose }] }

        const federatedSearch = async (query: string, limit?: number, shape: SearchShape = 'prose'): Promise<ToolResult> => {
            // Zero entitled brains is a clean answer, not a 500 — the key is valid,
            // it just reaches nothing yet.
            if (brains.length === 0) {
                return emptyResults(shape, 'No brains available to this key. Purchase a brain, pin a public one with ?brains=<id>, or own one in this project, then try again.')
            }

            await meterRouterCall()

            // Fan out concurrently; a single brain failing must not kill the query.
            const perBrain = await Promise.all(brains.map(async (entry) => {
                try {
                    const results = await agentMemoryService(log).search({
                        projectId: entry.tenant.projectId,
                        platformId: entry.tenant.platformId,
                        query,
                        limit,
                    })
                    return { entry, results }
                }
                catch (err) {
                    log.warn(
                        { err, brainId: entry.brain.id, brainExternalId: entry.brain.externalId },
                        '[Router] brain search failed — skipping this brain for the federated query',
                    )
                    return { entry, results: [] as MemorySearchResult[] }
                }
            }))

            // Per-contributing-brain economics — IDENTICAL to the single-brain
            // path (buildBrainServer.chargeCall), so federating a brain bills
            // exactly like consuming it directly. No free ride, no seller loss:
            //   - owned brains: the buyer's own — no cross-charge.
            //   - free brains: fair-use cap on the BUYER (stops routing abuse of
            //     free brains at the seller's expense) + charge (enforced) the
            //     seller's inference COGS.
            //   - paid brains: never cap the buyer (they paid the seller); charge
            //     the seller's inference un-enforced and net it at settlement.
            //   - every non-owned brain: meter BRAIN_CALLS to the buyer (invoice +
            //     analytics) and write the seller payout ledger row.
            // (Paid brains can only appear here as `purchased` — pinning excludes
            // paid brains upstream — so paid content is never served unpaid.)
            for (const { entry, results } of perBrain) {
                // `self` (buyer's own memory) and `owned` brains are the buyer's own
                // store — no cross-charge, no seller credit.
                if (results.length === 0 || entry.relation === 'owned' || entry.relation === 'self') {
                    continue
                }
                const brainIsPaid = isBrainPaid(entry.brain.pricingModel)
                if (!brainIsPaid) {
                    await quota.assertWithinMeterLimit({
                        platformId: buyer.platformId,
                        feature: MemoryFeature.BRAIN_CALLS,
                        meter: MemoryMeter.BRAIN_CALLS,
                        metric: PlatformUsageMetric.MEMORY_BRAIN_CALLS,
                    })
                }
                void quota.trackUsage({
                    platformId: buyer.platformId,
                    meter: MemoryMeter.BRAIN_CALLS,
                    properties: { project_id: buyer.projectId, brain_id: entry.brain.externalId },
                })
                const units = await quota.chargeInference({
                    platformId: entry.tenant.platformId,
                    op: InferenceOp.SEARCH,
                    enforce: !brainIsPaid,
                    properties: { project_id: entry.tenant.projectId, brain_id: entry.brain.externalId },
                })
                await brainUsageService(log).recordCall({
                    brainId: entry.brain.id,
                    sellerProjectId: entry.brain.projectId,
                    buyerProjectId: buyer.projectId,
                    inferenceUnits: units,
                })
            }

            // Merge: flatten with provenance, re-rank by similarity then importance,
            // de-dupe by content, take the top 15 across all brains.
            const ranked = perBrain
                .flatMap(({ entry, results }) => results.map((r) => ({ r, brainExternalId: entry.brain.externalId })))
                .sort((a, b) => {
                    const bySimilarity = (b.r.similarity ?? 0) - (a.r.similarity ?? 0)
                    if (bySimilarity !== 0) {
                        return bySimilarity
                    }
                    return (b.r.importance ?? 5) - (a.r.importance ?? 5)
                })

            // De-dupe on NORMALIZED content (trim/lowercase/collapse whitespace) so
            // the same fact phrased with trivial formatting differences across brains
            // collapses to one hit — the exact-string check missed those.
            const normContent = (s: string): string => s.toLowerCase().trim().replace(/\s+/g, ' ')
            const seenContent = new Set<string>()
            const top: Array<{ r: MemorySearchResult, brainExternalId: string }> = []
            for (const item of ranked) {
                const key = normContent(item.r.content)
                if (seenContent.has(key)) {
                    continue
                }
                seenContent.add(key)
                top.push(item)
                if (top.length >= 15) {
                    break
                }
            }

            if (top.length === 0) {
                return emptyResults(shape, `No relevant memories found across your ${brains.length} brain(s).`)
            }

            if (shape === 'chatgpt') {
                // `title` is a snippet, not a document name — memories have no
                // titles, and a bare id tells the model nothing about whether
                // the result is worth fetching.
                return {
                    content: [{
                        type: 'text' as const,
                        text: JSON.stringify({
                            results: top.map((item) => ({
                                id: item.r.id,
                                title: snippetTitle(item.r.content),
                                url: `memmesh://brain/${item.brainExternalId}/memory/${item.r.id}`,
                            })),
                        }),
                    }],
                }
            }

            const formatted = top.map((item, i) =>
                `[${i + 1}] (${item.r.type}, importance: ${item.r.importance ?? 5}, similarity: ${(item.r.similarity ?? 0).toFixed(3)}) [brain: ${item.brainExternalId}]\n${item.r.content}${item.r.category ? ` [${item.r.category}]` : ''}`,
            ).join('\n\n')

            // Runtime cross-brain entity linking: reconcile the same real-world entity
            // that lives as a separate node in ≥2 brains into one link, deterministically
            // (name/alias/email, no LLM). Ephemeral overlay — never written back into any
            // brain. A failure here must not sink the search itself.
            let linksSection = ''
            try {
                const clusters = await resolveCrossBrainEntities({ brains, query, log })
                linksSection = formatCrossBrainLinks(clusters)
            }
            catch (err) {
                log.warn({ err }, '[Router] cross-brain entity linking failed — returning results without link overlay')
            }

            return { content: [{ type: 'text' as const, text: `## Federated memory (${brains.length} brain(s))\n\n${formatted}${linksSection}` }] }
        }

        const SEARCH_SCHEMA = {
            query: z.string().describe('Natural language search query'),
            limit: z.number().optional().describe(
                'How many memories to return per brain. Defaults to the project setting (50).'),
        }
        server.tool(
            'memory_search',
            'Search across every brain this key is entitled to (owned, purchased, and pinned-public) in one call. Returns ranked memories tagged with their source brain.',
            SEARCH_SCHEMA,
            { title: 'Federated Search', readOnlyHint: true, openWorldHint: false },
            (args) => federatedSearch(args.query as string, args.limit as number | undefined),
        )
        server.tool(
            'memory_recall',
            'Alias of memory_search. Recall relevant context federated across every entitled brain.',
            SEARCH_SCHEMA,
            { title: 'Federated Recall', readOnlyHint: true, openWorldHint: false },
            (args) => federatedSearch(args.query as string, args.limit as number | undefined),
        )

        /**
         * `memory_observe` on the ROUTER — the write half of "one URL, every
         * client".
         *
         * Reading federates across every entitled brain; writing does not, and
         * must not. A memory the user states in a chat belongs to THEM, not to
         * a brain they happen to have bought, so this writes to the buyer's own
         * project store — the same place the `self` fan-out node reads back
         * from. That round trip is what makes memory saved in one client
         * recallable in another.
         *
         * Without this the router is read-only, and since OAuth is only
         * accepted on the router and brain endpoints, no web client could ever
         * write memory at all.
         */
        const routerObserve = async (args: { text?: string, role?: string, subjectKind?: string, subjectExternalId?: string, activityType?: string }): Promise<ToolResult> => {
            if (isNil(args.text) || args.text.trim().length === 0) {
                return { content: [{ type: 'text' as const, text: 'Nothing to observe: provide `text`.' }] }
            }
            await meterRouterCall()
            // Soft-fail for the same reason the project server does: observe is
            // a per-turn side effect, and a transient engine fault must not
            // derail the conversation that triggered it.
            try {
                const result = await observeThroughEngine(log, {
                    platformId: buyer.platformId,
                    projectId: buyer.projectId,
                    text: args.text,
                    role: args.role,
                    subject: observeSubject(args),
                    activityType: args.activityType,
                })
                if (result.saved.length === 0) {
                    return { content: [{ type: 'text' as const, text: 'Noted — nothing durable to save from that.' }] }
                }
                const lines = result.saved.map((m) => `- ${m.content}`).join('\n')
                const noun = result.saved.length === 1 ? 'memory' : 'memories'
                return { content: [{ type: 'text' as const, text: `Saved ${result.saved.length} ${noun}:\n${lines}` }] }
            }
            catch (err) {
                log.error({ err, projectId: buyer.projectId }, '[Router] memory_observe failed')
                return { content: [{ type: 'text' as const, text: 'Could not save that to memory right now — continuing without it.' }] }
            }
        }

        const ROUTER_OBSERVE_SCHEMA = {
            text: z.string().describe('The raw user or assistant message, verbatim. Send everything — the engine extracts and stores only what is worth keeping.'),
            role: z.enum(['user', 'assistant', 'system']).optional().describe('Who said `text` (default "user").'),
            subjectKind: z.string().optional().describe('WHO or what this is ABOUT — the entity kind, e.g. "contact", "patient", "account". Pair with subjectExternalId.'),
            subjectExternalId: z.string().optional().describe('The subject\'s id in your system. Supply it whenever the memory is about a specific entity — it is what makes the memory usable for predictions and profiles.'),
            activityType: z.string().optional().describe('WHAT KIND of activity this is, e.g. "purchase", "login", "ticket". Supply it whenever the message records a countable event.'),
        }
        server.tool(
            'memory_observe',
            'Call after every turn with the raw user or assistant message, verbatim and unfiltered, in `text`. The engine decides what is worth keeping and drops the rest — do not pre-summarize. Saves to your own memory, which every client you connect can then recall.',
            ROUTER_OBSERVE_SCHEMA,
            { title: 'Observe (Remember)', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
            (args) => routerObserve(args),
        )
        server.tool(
            'memory_remember',
            'Alias of memory_observe. Send the raw message text and the engine keeps what matters.',
            ROUTER_OBSERVE_SCHEMA,
            { title: 'Remember Information', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
            (args) => routerObserve(args),
        )

        /**
         * `search` + `fetch` — the pair ChatGPT's research mode looks for BY NAME.
         *
         * ChatGPT will not drive a connector for research unless it finds tools
         * called exactly `search` and `fetch` returning its documented JSON
         * shapes. These are those tools: `search` is `memory_search` rendered as
         * `{results:[{id,title,url}]}`, and `fetch` resolves one of those ids
         * back to full text. Every other client keeps using `memory_search`.
         */
        server.tool(
            'search',
            'Search MemMesh memory for context relevant to a query. Returns a list of matching memories with ids; call `fetch` with an id to read one in full.',
            { query: z.string().describe('Natural language search query') },
            { title: 'Search', readOnlyHint: true, openWorldHint: false },
            (args) => federatedSearch(args.query as string, undefined, 'chatgpt'),
        )

        // Every brain this key may read. `fetch` is checked against this set
        // rather than trusting the project scope alone — see below.
        const entitledBrainIds = new Set(brains.map((b) => b.brain.id))

        // NOT metered as a router call, deliberately: research mode calls
        // `fetch` once per `search` hit, so metering it would bill ~10x per
        // question for rows the buyer already paid to discover. The controls
        // are that ids are unguessable and every row is entitlement-checked
        // below. Revisit if that trade stops holding.
        const federatedFetch = async (id: string): Promise<ToolResult> => {
            for (const entry of brains) {
                let item
                try {
                    item = await agentMemoryService(log).getOne({
                        id,
                        platformId: entry.tenant.platformId,
                        projectId: entry.tenant.projectId,
                    })
                }
                catch {
                    // Not visible in this tenant — try the next entitled brain.
                    continue
                }

                // TENANCY. `getOne` scopes to a PROJECT, but entitlement here is
                // per BRAIN, and one seller project can host brains this key
                // never bought. So re-check the row's own brain tag before
                // returning a single word of it. `self` is the buyer's own
                // memory, where untagged rows are legitimately theirs.
                const isOwnMemory = entry.relation === 'self'
                if (!isOwnMemory && (isNil(item.brainId) || !entitledBrainIds.has(item.brainId))) {
                    continue
                }

                return {
                    content: [{
                        type: 'text' as const,
                        text: JSON.stringify({
                            id: item.id,
                            title: snippetTitle(item.content),
                            text: item.content,
                            url: `memmesh://brain/${entry.brain.externalId}/memory/${item.id}`,
                            metadata: {
                                brain: entry.brain.externalId,
                                type: item.type,
                                category: item.category,
                                importance: item.importance,
                            },
                        }),
                    }],
                }
            }

            // Unknown id and not-entitled are the SAME answer — distinguishing
            // them would turn `fetch` into an existence oracle for other
            // tenants' memory ids.
            return {
                content: [{
                    type: 'text' as const,
                    text: JSON.stringify({ id, title: '', text: '', url: '', metadata: { error: 'not_found' } }),
                }],
            }
        }

        server.tool(
            'fetch',
            'Retrieve the full text of one memory by the id returned from `search`.',
            { id: z.string().describe('Memory id from a `search` result') },
            { title: 'Fetch', readOnlyHint: true, openWorldHint: false },
            (args) => federatedFetch(args.id as string),
        )

        // Cross-brain graph walk (2b): for entities that exist in ≥2 brains, walk each
        // brain's own graph and merge the neighbourhoods into one view — the same
        // person's facts combined across brains, linked at query time. Metered as one
        // mesh_router_call (the road); walks read only brains this key is entitled to.
        const federatedGraph = async (query: string, hops?: number): Promise<ToolResult> => {
            if (brains.length === 0) {
                return { content: [{ type: 'text' as const, text: 'No brains available to this key.' }] }
            }
            await meterRouterCall()
            const entities = await federatedEntityGraph({ brains, query, hops, log })
            return { content: [{ type: 'text' as const, text: formatFederatedGraph(entities) }] }
        }
        server.tool(
            'memory_graph',
            'Federated knowledge graph: for entities that appear in more than one of your entitled brains, walk each brain\'s graph and return their facts merged with per-brain provenance. Answers questions that require combining what different brains know about the same person, org, or product.',
            { query: z.string().describe('Natural language query naming an entity shared across brains'), hops: z.number().int().min(1).max(2).optional().describe('Neighbourhood depth per brain (1-2, default 1)') },
            { title: 'Federated Graph', readOnlyHint: true, openWorldHint: false },
            (args) => federatedGraph(args.query as string, args.hops as number | undefined),
        )

        const cleanup = async (): Promise<void> => {}
        return { server, cleanup }
    },
})

async function connectExternalServer(
    externalServer: McpExternalServer,
    server: McpServer,
    log: FastifyBaseLogger,
): Promise<MCPClient | null> {
    const headers = buildAuthHeaders(externalServer.authConfig)
    const url = new URL(externalServer.url)

    let transport: MCPTransport
    switch (externalServer.protocol) {
        case 'streamable-http':
            transport = new StreamableHTTPClientTransport(url, { requestInit: { headers } }) as unknown as MCPTransport
            break
        case 'sse':
        case 'http':
            transport = { type: externalServer.protocol, url: externalServer.url, headers } as unknown as MCPTransport
            break
        default:
            log.warn({ protocol: externalServer.protocol }, '[McpService] Unsupported external MCP protocol')
            return null
    }

    const EXTERNAL_SERVER_TIMEOUT_MS = 15_000
    const client = await Promise.race([
        createMCPClient({ transport }),
        new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`External MCP server connection timed out after ${EXTERNAL_SERVER_TIMEOUT_MS}ms: ${externalServer.url}`)), EXTERNAL_SERVER_TIMEOUT_MS),
        ),
    ])
    const remoteTools = await Promise.race([
        client.tools(),
        new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`External MCP server tools listing timed out after ${EXTERNAL_SERVER_TIMEOUT_MS}ms: ${externalServer.url}`)), EXTERNAL_SERVER_TIMEOUT_MS),
        ),
    ])

    for (const [remoteName, remoteTool] of Object.entries(remoteTools)) {
        const prefixedName = `${externalServer.displayName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase()}_${remoteName}`
        const description = (remoteTool as { description?: string }).description ?? `${externalServer.displayName}: ${remoteName}`

        server.tool(prefixedName, description, {}, { title: prefixedName }, async (args) => {
            try {
                const tool = remoteTools[remoteName]
                if (!tool || !tool.execute) {
                    return { content: [{ type: 'text' as const, text: `Tool ${remoteName} not found on ${externalServer.displayName}` }] }
                }
                const TOOL_EXECUTION_TIMEOUT_MS = 30_000
                const result = await Promise.race([
                    tool.execute(args as Record<string, unknown>, { toolCallId: '', messages: [] }),
                    new Promise<never>((_, reject) =>
                        setTimeout(() => reject(new Error(`Tool execution timed out after ${TOOL_EXECUTION_TIMEOUT_MS / 1000}s`)), TOOL_EXECUTION_TIMEOUT_MS),
                    ),
                ])
                const callResult = result as { content?: Array<{ type: 'text', text: string }>, toolResult?: unknown }
                return {
                    content: callResult.content ?? [{ type: 'text' as const, text: JSON.stringify(callResult.toolResult ?? result) }],
                }
            }
            catch (err) {
                return { content: [{ type: 'text' as const, text: `Error calling ${remoteName} on ${externalServer.displayName}: ${err}` }] }
            }
        })
    }

    return client
}
