import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    apId,
    CreateMemoryItemRequest,
    FileCompression,
    FileType,
    MemoryFeedbackRating,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { fileService } from '../../file/file.service'
import { memoryClient } from '../../memory-client'
import { agentChatIdentityService } from '../agent-identity/agent-chat-identity-service'
import { agentMemoryService } from './agent-memory-item-service'
import { memoryIngestQueue } from './memory-ingest-queue'
import { buildConversationContext } from './conversation-context'
import { observeThroughEngine } from './observe-through-engine'
import { brainAccessGuard } from './brain-access'
import { readableAudiences } from './memory-audience'

export const projectMemoryController: FastifyPluginAsyncTypebox = async (app) => {
    // Guards every route below, including ones added later. `brainId` arrives
    // from the caller here (unlike MCP, where it is closed over), so it is an
    // authorization input and has to be checked before it reaches a filter.
    app.addHook('preHandler', brainAccessGuard('project-memory'))


    // GET /mine — list current user's memories across all agents
    app.get('/mine', GetMyMemoriesRoute, async (req) => {
        const identity = await agentChatIdentityService(req.log).getOrCreateByUserId({
            projectId: req.projectId,
            userId: req.principal.id,
        })
        return agentMemoryService(req.log).list({
            projectId: req.projectId,
            chatIdentityId: identity.id,
            scope: MemoryScope.USER,
            limit: req.query.limit,
            offset: req.query.offset,
        })
    })

    // PATCH /mine/:memoryId — correct one of MY OWN memories.
    //
    // OWNER-SCOPED, unlike the operator routes. The plain `DELETE /:memoryId`
    // below scopes by project, which is correct for an admin console — a
    // project admin may act on any of the project's memory — and wrong for a
    // person managing what is remembered about THEM. At project scope,
    // "correct this" is a button that edits someone else's row.
    app.patch('/mine/:memoryId', UpdateMyMemoryRoute, async (req, reply) => {
        const identity = await agentChatIdentityService(req.log).getOrCreateByUserId({
            projectId: req.projectId,
            userId: req.principal.id,
        })
        const owned = await agentMemoryService(req.log).isOwnedBy({
            id: req.params.memoryId,
            projectId: req.projectId,
            chatIdentityId: identity.id,
        })
        if (!owned) {
            // Same response for "not yours" and "does not exist", so this
            // cannot be used to probe which memories a project holds.
            return reply.status(404).send({ message: 'Memory not found' })
        }
        return agentMemoryService(req.log).update({
            id: req.params.memoryId,
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            request: { content: req.body.content },
        })
    })

    // DELETE /mine/:memoryId — forget one of MY OWN memories. Owner-scoped for
    // the same reason as the PATCH above.
    app.delete('/mine/:memoryId', DeleteMyOwnMemoryRoute, async (req, reply) => {
        const identity = await agentChatIdentityService(req.log).getOrCreateByUserId({
            projectId: req.projectId,
            userId: req.principal.id,
        })
        const owned = await agentMemoryService(req.log).isOwnedBy({
            id: req.params.memoryId,
            projectId: req.projectId,
            chatIdentityId: identity.id,
        })
        if (!owned) {
            return reply.status(404).send({ message: 'Memory not found' })
        }
        await agentMemoryService(req.log).delete(req.params.memoryId, req.projectId)
        return {}
    })

    // POST /feedback — submit feedback on a response that used memories
    app.post('/feedback', SubmitFeedbackRoute, async (req) => {
        await agentMemoryService(req.log).addFeedback({
            memoryId: req.body.memoryId,
            responseId: req.body.responseId,
            rating: req.body.rating,
            comment: req.body.comment,
            userId: req.principal.id,
        })
        return {}
    })

    // DELETE /:memoryId — PROJECT-SCOPED delete. NOT owner-scoped.
    //
    // This route was commented "delete own memory" and scoped only by project,
    // which are two different things. Any principal holding WRITE_MEMORY on the
    // project could delete ANY memory in it through an endpoint whose name
    // said otherwise — and the name is what invites a product surface to wire
    // a user-facing "forget this" button straight to it.
    //
    // The scoping itself is correct for what this actually is: an integrator's
    // API key deleting rows in its own project is exactly the intended use, and
    // narrowing that would break every SDK caller. So the route keeps its
    // behaviour for machine principals and gets an honest name, plus the one
    // guard that was genuinely missing below.
    //
    // The end-user counterpart is DELETE /mine/:memoryId, which 404s on
    // anything that is not the caller's own.
    app.delete('/:memoryId', DeleteMyMemoryRoute, async (req, reply) => {
        const owner = await agentMemoryService(req.log).ownershipOf({
            id: req.params.memoryId,
            projectId: req.projectId,
        })
        if (owner == null) {
            return reply.status(404).send({ message: 'Memory not found' })
        }

        // A signed-in PERSON may not delete another person's USER-scoped memory
        // here. That is the one case where project scope and the row's real
        // owner come apart in a way that matters: USER-scope rows are what a
        // named individual said about themselves, and one project member
        // quietly erasing another's is not an operator action, it is a
        // privacy incident with no audit trail.
        //
        // Machine principals (SERVICE / ENGINE) are deliberately exempt — they
        // have no chat identity to compare against, and an integrator's backend
        // managing its own project's rows is the intended use of this route.
        //
        // Deliberate erasure of someone else's memory is a real need; it goes
        // through the compliance endpoints, which are hash-chain audited.
        if (req.principal.type === PrincipalType.USER && owner.scope === MemoryScope.USER) {
            const identity = await agentChatIdentityService(req.log).getOrCreateByUserId({
                projectId: req.projectId,
                userId: req.principal.id,
            })
            if (owner.chatIdentityId !== identity.id) {
                return reply.status(403).send({
                    message: 'This memory belongs to another person. Use the compliance erasure endpoints, which record who erased what.',
                })
            }
        }

        await agentMemoryService(req.log).delete(req.params.memoryId, req.projectId)
        return {}
    })

    // POST /attachments — multimodal memory ingest (image, voice, document).
    //
    // Body carries a base64-encoded blob + its mime type + the subject
    // the memory should attribute to. The handler stores the blob via
    // fileService, then creates a memory item with metadata pointing
    // back at the file id. Caption / transcript / extracted text can be
    // supplied in `content` (caller-provided); auto-extraction is gated
    // behind future flags:
    //   - AP_MEMORY_VISION_ENABLED   — vision pass on images
    //   - AP_MEMORY_ASR_ENABLED      — ASR pass on audio
    //   - AP_MEMORY_DOC_EXTRACT_ENABLED — pdftotext / docx parse on documents
    app.post('/attachments', CreateAttachmentRoute, async (req) => {
        const platformId = req.principal.platform.id
        const buffer = Buffer.from(req.body.dataBase64, 'base64')
        const fileRow = await fileService(req.log).save({
            data: buffer,
            size: buffer.length,
            type: FileType.MEMORY_ATTACHMENT,
            compression: FileCompression.NONE,
            projectId: req.projectId,
            platformId,
            fileName: req.body.fileName,
        })

        const modality = inferModality(req.body.mimeType)

        const created = await agentMemoryService(req.log).create({
            projectId: req.projectId,
            platformId,
            request: {
                content: req.body.content ?? `[${modality}] ${req.body.fileName ?? 'attachment'}`,
                type: MemoryItemType.EVENT,
                scope: MemoryScope.PROJECT,
                importance: req.body.importance ?? 5,
                source: MemoryItemSource.ADMIN_CREATED,
                // Event time, not ingest time — validFrom is what behavior
                // mining buckets on, so a back-dated attachment has to set it.
                // Previously occurredAt only reached metadata (below), where
                // nothing reads it, and validFrom silently defaulted to now().
                validFrom: req.body.occurredAt,
                metadata: {
                    subject: req.body.subject,
                    modality,
                    fileId: fileRow.id,
                    mimeType: req.body.mimeType,
                    fileName: req.body.fileName,
                    sizeBytes: buffer.length,
                    ...(req.body.activityType ? { eventType: req.body.activityType } : {}),
                    ...(req.body.occurredAt ? { occurredAt: req.body.occurredAt } : {}),
                    ...(req.body.metadata ?? {}),
                },
            },
        })

        return created
    })

    // POST /bulk — create many memory items in one request.
    //
    // The missing supply-side primitive: every other write path is single-item
    // and expects the caller to hand over one already-formed memory. Seeding a
    // brain from a corpus (a public dataset, a document dump, a backfill) means
    // thousands of items, and one HTTP round-trip each is both slow and a
    // needless load multiplier. This loops the SAME `create` path — so every
    // item still gets the real scope/impact/status classification, quota
    // accounting, and the gRPC-or-TypeORM write cutover — just with bounded
    // in-process concurrency and a per-item outcome so a caller can retry only
    // the failures. Partial success is a success (HTTP 200 with counts), not an
    // all-or-nothing transaction: at corpus scale one poison record must not
    // sink the batch.
    app.post('/bulk', BulkIngestRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.projectId
        const service = agentMemoryService(req.log)

        const results = await mapWithConcurrency(
            req.body.items,
            BULK_INGEST_CONCURRENCY,
            async (item) => service.create({ projectId, platformId, request: item }),
        )

        const errors = results
            .map((r, index) => (r.ok ? null : { index, message: r.error }))
            .filter((e): e is { index: number, message: string } => e !== null)

        return {
            requested: req.body.items.length,
            saved: results.filter((r) => r.ok).length,
            failed: errors.length,
            // Cap the echoed errors so a wholly-bad batch can't return a
            // megabyte of messages; the counts above are always exact.
            errors: errors.slice(0, BULK_INGEST_MAX_ERRORS),
        }
    })

    // POST /bulk/enqueue — the ASYNC counterpart to /bulk. Instead of writing
    // every item synchronously (which fans out N-wide against the engine and,
    // at corpus scale, saturates its DB pool + OpenSearch writes), this durably
    // enqueues each item and returns immediately. A bounded pool of workers
    // (the memory-predict tier) drains the queue and runs the identical
    // create() path, retrying with backoff until the save is confirmed — so
    // ingest APPEARS instant, the data is protected by the queue, and engine
    // write concurrency is capped by the worker pool rather than the caller.
    // Primary use: seeding a project/brain from a large corpus at full speed.
    app.post('/bulk/enqueue', BulkEnqueueRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        const projectId = req.projectId
        const jobs = req.body.items.map((request) => ({
            // Stable id up front so a retried job upserts the same row.
            id: apId(),
            projectId,
            platformId,
            request,
        }))
        const enqueued = await memoryIngestQueue.enqueue(jobs)
        return reply.status(202).send({ enqueued })
    })

    // GET /ingest-queue/stats — queue depth for monitoring drain progress.
    app.get('/ingest-queue/stats', IngestQueueStatsRoute, async () => {
        return memoryIngestQueue.stats()
    })

    // POST /media — ingest an image/audio/document. Unlike /attachments (which
    // stores the file + a caller-captioned memory), this proxies the engine's
    // IngestMedia RPC: LiteLLM extracts the text, which then runs through the
    // full Observe pipeline (extraction → graph → belief revision → embedding).
    app.post('/media', IngestMediaRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.projectId
        const media = new Uint8Array(Buffer.from(req.body.dataBase64, 'base64'))
        return memoryClient.ingestMedia(
            {
                media,
                mimeType: req.body.mimeType,
                userId: req.body.userId,
                agentId: req.body.agentId,
                sessionId: req.body.sessionId,
                source: req.body.source,
                platformId,
                projectId,
            },
            { platformId, projectId },
        )
    })

    // POST /observe — feed raw text to the engine's Observe RPC. Unlike the
    // single-item write paths (/bulk, /attachments), this hands the engine a
    // block of raw content and lets it extract, classify, and store however
    // many memories are worth keeping (candidateCount before dedupe/budget,
    // saved[] after). The flow gets back the memories the engine kept.
    app.post('/observe', ObserveRoute, async (req) => {
        return observeThroughEngine(req.log, {
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            text: req.body.text,
            role: req.body.role,
            userId: req.body.userId,
            agentId: req.body.agentId,
            sessionId: req.body.sessionId,
            occurredAt: req.body.occurredAt,
            subject: req.body.subject,
            activityType: req.body.activityType,
            brainId: req.body.brainId,
        })
    })

    // POST /context — assemble injectable context FOR A CONVERSATION.
    //
    // The read counterpart of /observe, and the endpoint a host application
    // calls once per turn. `/search` answers "find me rows matching this
    // query"; this answers "here is what the model should know before it
    // replies, in at most N tokens" — which is the question integrators
    // actually have, and the one every one of them was previously answering
    // for themselves with their own glue.
    app.post('/context', BuildContextRoute, async (req) => {
        return buildConversationContext(req.log, {
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            conversation: req.body.conversation ?? req.body.turns ?? '',
            intent: req.body.intent,
            tokenBudget: req.body.tokenBudget,
            limit: req.body.limit,
            excludeCategories: req.body.excludeCategories,
            brainId: req.body.brainId,
            // Row-level read access. This route has a principal, so it can say
            // what the caller holds; the context path was left unwired when
            // the ACL landed because `actor` is a string, not a principal.
            audience: readableAudiences({
                id: req.principal.id,
                type: req.principal.type,
                projectId: req.projectId,
            }),
            // Lets a caller that remembers last turn's digest be told
            // "unchanged" instead of being handed the same block again.
            lastContextDigest: req.body.lastContextDigest,
        })
    })

    // POST /traces — record how a task was actually reasoned through.
    //
    // The entry point of the reasoning loop. Procedures can be INDUCED from
    // enough traces of the same shape, and matched against future tasks — but
    // the engine RPC shipped with nothing exposing it, so the trace corpus
    // stayed empty and both downstream stages had nothing to work on.
    //
    // `verified` is deliberately TRI-STATE (true / false / omitted). Induction
    // generalises exemplars into method a model is later told to follow, so
    // "nobody checked" must not collapse into "fine" — omit the field rather
    // than guessing.
    app.post('/traces', RecordTraceRoute, async (req) => {
        const platformId = req.principal.platform.id
        const projectId = req.params.projectId
        return memoryClient.recordTrace(
            {
                question: req.body.question,
                steps: req.body.steps,
                answer: req.body.answer,
                verified: req.body.verified,
                verification: req.body.verification,
                evidenceMemoryIds: req.body.evidenceMemoryIds ?? [],
                durationMs: req.body.durationMs,
                model: req.body.model,
                idempotencyKey: req.body.idempotencyKey,
                brainId: req.body.brainId,
                platformId,
                projectId,
            },
            { platformId, projectId },
        )
    })
}

// Bounded fan-out for /bulk. High enough to keep the engine's write pipeline
// busy, low enough not to starve the rest of the API or the gRPC channel with
// one operator's corpus seed. Each create still does its own quota check, so
// this is a throughput knob, not a correctness one.
const BULK_INGEST_CONCURRENCY = 8
const BULK_INGEST_MAX_ITEMS = 1000
const BULK_INGEST_MAX_ERRORS = 50

export type BulkOutcome = { ok: true } | { ok: false, error: string }

/**
 * Run `worker` over `items` with at most `concurrency` in flight, preserving
 * input order in the result. A worker rejection becomes an `{ ok: false }`
 * outcome rather than failing the whole run — /bulk reports partial success by
 * design, so one bad record must not abort the batch. Exported for unit test.
 */
export async function mapWithConcurrency<T>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<unknown>,
): Promise<BulkOutcome[]> {
    const results = new Array<BulkOutcome>(items.length)
    let next = 0
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (true) {
            const index = next++
            if (index >= items.length) return
            try {
                await worker(items[index])
                results[index] = { ok: true }
            }
            catch (err) {
                results[index] = { ok: false, error: err instanceof Error ? err.message : String(err) }
            }
        }
    })
    await Promise.all(runners)
    return results
}

const MemoryReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['project-memory'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const MemoryWriteSecurity = {
    config: {
        security: securityAccess.project(
            // ENGINE = first-party flow pieces (MemMesh) writing memory as
            // themselves via the engine token; the project + platform are baked
            // into the token, so a flow can only write its own project's memory.
            [PrincipalType.USER, PrincipalType.SERVICE, PrincipalType.ENGINE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['project-memory'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const GetMyMemoriesRoute = {
    ...MemoryReadSecurity,
    schema: {
        ...MemoryReadSecurity.schema,
        description: 'List current user\'s memories across all agents',
        querystring: Type.Object({
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
            offset: Type.Optional(Type.Number({ minimum: 0 })),
        }),
    },
}

const SubmitFeedbackRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Submit feedback on an agent response that used memories',
        body: Type.Object({
            memoryId: Type.String(),
            responseId: Type.Optional(Type.String()),
            rating: Type.Enum(MemoryFeedbackRating),
            comment: Type.Optional(Type.String()),
        }),
    },
}

const UpdateMyMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Correct the content of one of the calling user\'s OWN memories. 404s for a memory that is not theirs.',
        params: Type.Object({ projectId: ApId, memoryId: ApId }),
        body: Type.Object({ content: Type.String({ minLength: 1, maxLength: 8000 }) }),
    },
}

const DeleteMyOwnMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Forget one of the calling user\'s OWN memories. 404s for a memory that is not theirs.',
        params: Type.Object({ projectId: ApId, memoryId: ApId }),
    },
}

const DeleteMyMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'PROJECT-SCOPED delete of a memory item — NOT owner-scoped. Any principal with WRITE_MEMORY on the project may delete any of the project\'s memory, which is the intended behaviour for an integrator\'s API key managing its own data. One exception: a signed-in USER cannot delete another person\'s USER-scoped memory here (403) — that goes through the audited compliance erasure endpoints. For the end-user "forget this about me" surface use DELETE /mine/:memoryId instead.',
        params: Type.Object({ projectId: ApId, memoryId: ApId }),
    },
}

/**
 * Map a mime type to a memory modality. Drives the `modality` field
 * on metadata and the default content placeholder when none is given.
 *
 * Document detection is intentionally permissive — anything that
 * looks like a real document mime (PDF, Office, plain text, markdown,
 * RTF, JSON/YAML/CSV) is grouped under 'document'. Everything else
 * falls through to 'attachment' so we still store the bytes without
 * mis-labeling them.
 */
function inferModality(mimeType: string): 'image' | 'audio' | 'document' | 'attachment' {
    if (mimeType.startsWith('image/')) return 'image'
    if (mimeType.startsWith('audio/')) return 'audio'
    if (mimeType.startsWith('video/')) return 'attachment' // video gets its own modality later
    if (
        mimeType === 'application/pdf' ||
        mimeType === 'application/msword' ||
        mimeType.startsWith('application/vnd.openxmlformats-officedocument') ||
        mimeType.startsWith('application/vnd.ms-') ||
        mimeType === 'application/rtf' ||
        mimeType === 'application/epub+zip' ||
        mimeType === 'application/json' ||
        mimeType === 'application/yaml' ||
        mimeType === 'application/x-yaml' ||
        mimeType === 'application/xml' ||
        mimeType.startsWith('text/')
    ) {
        return 'document'
    }
    return 'attachment'
}

const CreateAttachmentRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Create an image or voice memory. Body carries base64 bytes + mime + subject. Caller-provided content becomes the searchable caption/transcript; auto-captioning / ASR is a follow-up.',
        // Disable Fastify's default JSON body size limit (1 MB) on this
        // route — base64 makes image/audio payloads bigger than raw and
        // the route is admin-only so the abuse vector is limited.
        bodyLimit: 25 * 1024 * 1024, // 25 MB after base64
        body: Type.Object({
            subject: Type.Object({
                kind: Type.String(),
                externalId: Type.String(),
            }),
            mimeType: Type.String(),
            dataBase64: Type.String(),
            fileName: Type.Optional(Type.String()),
            content: Type.Optional(Type.String()),
            activityType: Type.Optional(Type.String()),
            occurredAt: Type.Optional(Type.String()),
            importance: Type.Optional(Type.Number({ minimum: 0, maximum: 10 })),
            metadata: Type.Optional(Type.Record(Type.String(), Type.Any())),
        }),
    },
}

const BulkIngestRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Bulk-create memory items in one call. Each item is the same shape as POST / (a single memory), runs through the identical scope/impact/status classification and durable-write path, and is accounted against the project\'s memory quota. Partial success returns HTTP 200 with { requested, saved, failed, errors[] } — retry only the failed indices. Primary use: seeding a project (and thus a brain) from a corpus or dataset.',
        // A thousand items of text run well past Fastify's 1 MB default.
        bodyLimit: 25 * 1024 * 1024,
        body: Type.Object({
            items: Type.Array(CreateMemoryItemRequest, { minItems: 1, maxItems: BULK_INGEST_MAX_ITEMS }),
        }),
    },
}

const BULK_ENQUEUE_MAX_ITEMS = 5000

const BulkEnqueueRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Async bulk-create: durably enqueue memory items and return HTTP 202 { enqueued } immediately. A bounded worker pool drains the queue through the same classification + durable-write path as POST /bulk, retrying until each save is confirmed. Use this over /bulk for large seeds — it appears instant, protects the data in the queue, and caps engine write concurrency at the worker pool.',
        bodyLimit: 50 * 1024 * 1024,
        body: Type.Object({
            items: Type.Array(CreateMemoryItemRequest, { minItems: 1, maxItems: BULK_ENQUEUE_MAX_ITEMS }),
        }),
    },
}

// Reads queue depth — allow the SERVICE principal (API key) too, since the
// same caller that enqueues via /bulk/enqueue (WRITE, SERVICE-allowed) needs to
// poll drain progress. MemoryReadSecurity is USER-only, which rejects API keys.
const IngestQueueStatsRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['project-memory'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Memory ingest queue depth (waiting/active/completed/failed/delayed) — monitor async bulk drain progress.',
    },
}

const IngestMediaRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Ingest a media item (image / audio / document) as base64. The engine extracts text via LiteLLM and runs it through the Observe pipeline, returning the created memories, the extracted text, the classified modality, and (if retained) the stored blob URI. Requires MEMORY_MULTIMODAL_ENABLED on the engine.',
        // base64 inflates payloads; lift Fastify's 1 MB default like /attachments.
        bodyLimit: 25 * 1024 * 1024, // 25 MB after base64
        body: Type.Object({
            mimeType: Type.String(),
            dataBase64: Type.String(),
            userId: Type.Optional(Type.String()),
            agentId: Type.Optional(Type.String()),
            sessionId: Type.Optional(Type.String()),
            source: Type.Optional(Type.String()),
        }),
    },
}

const RecordTraceRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Record how a task was actually reasoned through — the question, the ordered steps and tools, the answer, and whether it held up. Traces are the raw material a PROCEDURE can be induced from: enough traces of the same shape become a reusable method that later matches similar tasks. `verified` is tri-state — true (checked and correct), false (checked and wrong, kept as a counterexample), or OMITTED when nothing checked it. Do not send false for "we did not check": unverified reasoning is never generalised into method, and mislabelling it as wrong removes it from consideration entirely.',
        body: Type.Object({
            question: Type.String({ minLength: 1 }),
            steps: Type.Array(
                Type.Object({
                    text: Type.String({ minLength: 1 }),
                    tool: Type.Optional(Type.String()),
                    result: Type.Optional(Type.String()),
                }),
                { minItems: 1 },
            ),
            answer: Type.Optional(Type.String()),
            verified: Type.Optional(Type.Boolean()),
            verification: Type.Optional(Type.String()),
            evidenceMemoryIds: Type.Optional(Type.Array(Type.String())),
            durationMs: Type.Optional(Type.Number({ minimum: 0 })),
            model: Type.Optional(Type.String()),
            // Replay guard: a retried submission would otherwise store the same
            // trace twice, and duplicates BIAS induction — one trace counted
            // five times reads as a repeated, reliable pattern.
            idempotencyKey: Type.Optional(Type.String({ maxLength: 128 })),
            brainId: Type.Optional(ApId),
        }),
    },
}

const BuildContextRoute = {
    config: {
        security: securityAccess.project(
            // Same principal set as the write path: the caller here is usually
            // an integrator's backend or a first-party flow, not a browser
            // session. READ permission, because assembling context mutates
            // nothing a caller can observe (lastAccessedAt is bookkeeping).
            [PrincipalType.USER, PrincipalType.SERVICE, PrincipalType.ENGINE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['project-memory'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description:
            'Assemble injectable context for a conversation within a token budget. Returns the ready-to-inject block plus the ids that reached it, the token estimate, and how many candidates the budget dropped — so a caller can tell "nothing known" apart from "budget too small".',
        body: Type.Object({
            // Either shape. `turns` is preferred: subject attribution reads the
            // last HUMAN turn, and concatenating a conversation into one string
            // destroys the turn boundaries that makes possible.
            conversation: Type.Optional(Type.String()),
            turns: Type.Optional(Type.Array(Type.Object({
                role: Type.Optional(Type.String()),
                content: Type.String(),
            }))),
            intent: Type.Optional(Type.String({ maxLength: 1024 })),
            tokenBudget: Type.Optional(Type.Number({ minimum: 1, maximum: 32000 })),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
            excludeCategories: Type.Optional(Type.Array(Type.String())),
            brainId: Type.Optional(Type.String()),
            // The digest this conversation was last given, from a previous
            // response's `contextDigest`. Send it back and an unchanged block
            // returns `unchanged: true` with a null context instead of the same
            // text again.
            lastContextDigest: Type.Optional(Type.String({ maxLength: 64 })),
        }),
    },
}

const ObserveRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description:
            'Feed raw text to the memory engine\'s Observe pipeline (extraction → graph → belief revision → embedding). The engine extracts and stores however many memories are worth keeping, returning { saved: MemoryItem[], candidateCount } — the kept items plus how many candidates were found before the dedupe/budget pass.',
        body: Type.Object({
            text: Type.String({ minLength: 1 }),
            role: Type.Optional(Type.String()),
            userId: Type.Optional(Type.String()),
            agentId: Type.Optional(Type.String()),
            sessionId: Type.Optional(Type.String()),
            occurredAt: Type.Optional(Type.String()),
            // WHICH BRAIN. Without it every observe lands in the project's
            // single resolved brain, so a tenant holding several corpora cannot
            // keep them apart — a brain-scoped search returns all of them.
            brainId: Type.Optional(Type.String()),
            // WHO this is ABOUT. Without it the memories this write produces
            // are searchable but behaviourally invisible — predict, profile,
            // cohort and behaviour discovery all resolve a subject first.
            // WHAT KIND of activity this is, stamped verbatim as the event
            // type on every memory extracted from `text`.
            //
            // The sibling of `subject` below, and for the same reason: both are
            // facts the CALLER knows, and leaving either to extraction produces
            // a row that looks fine and is behaviourally wrong. Derived
            // prediction targets match an event type EXACTLY — `absent(purchase,
            // 90d)` means the event literally named `purchase` — so an inferred,
            // drifting category cannot serve them.
            //
            // Same field name as POST /attachments, which already had it.
            activityType: Type.Optional(Type.String({ maxLength: 128 })),
            subject: Type.Optional(Type.Object({
                kind: Type.String({ minLength: 1, maxLength: 64 }),
                externalId: Type.String({ minLength: 1, maxLength: 128 }),
            })),
        }),
    },
}
