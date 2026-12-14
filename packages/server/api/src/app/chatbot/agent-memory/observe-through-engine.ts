import { InferenceOp } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { brainRepository } from '../../brain/brain-service'
import { databaseConnection } from '../../database/database-connection'
import { memoryClient } from '../../memory-client'
import { ObserveResponse } from '../../memory-client/generated/memory'
import { writeDepKeys } from './agent-memory-item-service'
import { memoryQuotaService } from './billing/memory-quota.service'
import { deriveSessionKey, parseSpeaker } from './memory-axes'
import { resolveSubject } from './subject-inference'

// The single source of truth for "feed raw text to the engine's Observe
// pipeline and let it keep what's worth keeping." Both the REST `POST /observe`
// route and the MCP `memory_observe` tool funnel through here so extraction,
// the per-brain KG toggle, and EXTRACT_KG metering stay identical across
// transports. This is the noise-filtering write path — unlike the verbatim
// single-item `agentMemoryService.create()`, the engine decides what (if
// anything) is memorable, returning { saved, candidateCount }.

export type ObserveThroughEngineParams = {
    platformId: string
    projectId: string
    text: string
    role?: string
    userId?: string
    agentId?: string
    sessionId?: string
    occurredAt?: string
    /**
     * WHO this observation is ABOUT — the field the entire behavioural surface
     * keys on (predict, profile, cohort, behaviours, what-if all resolve a
     * memory's subject before they can use it).
     *
     * Distinct from `userId`, which says who was SPEAKING. An agent recording
     * "the customer wants to reschedule" is the case where they differ, and it
     * is the main case this product exists for.
     *
     * Omitting it is not an error, but it makes every memory this write
     * produces behaviourally invisible: retrievable by search, never predicted
     * from. QA has 182k memories and 98 subjects because nothing sent this.
     */
    subject?: { kind: string, externalId: string }
    /** Caller-declared event type, stamped verbatim (see the engine's with_attribution). */
    activityType?: string
    /**
     * WHICH BRAIN these memories belong to.
     *
     * The engine resolves a project's single brain for its KG toggle, which is
     * right for a tenant with one brain and wrong for anyone holding several —
     * seeding ten corpora into one project put every memory in the same brain,
     * so a brain-scoped search returned all ten. `create()` has always accepted
     * this; observe had no way to express it, which made the endpoint unusable
     * for exactly the multi-brain case the product is built around.
     *
     * Stamped after the engine returns, the same way create() does it.
     */
    brainId?: string
}

export async function observeThroughEngine(
    log: FastifyBaseLogger,
    params: ObserveThroughEngineParams,
): Promise<ObserveResponse> {
    const { platformId, projectId } = params

    // Per-brain KG-extraction override. A brain is 1:1 with its project tenant
    // on the ingest path, so the project's brain carries the toggle. null/absent
    // → undefined → the engine falls back to its global default; an explicit
    // true/false overrides it for this write.
    const brain = await brainRepository().findOneBy({ projectId })
    const kgExtraction = brain?.kgExtractionEnabled ?? undefined

    // Resolve WHO this is about. An explicit subject always wins; absent one we
    // infer from the turn itself (see subject-inference.ts for why guessing is
    // the safer failure here). Kill-switch rather than opt-in: the silent gap
    // this closes is the default state, so shipping it off would change nothing.
    const inferenceEnabled = process.env.AP_MEMORY_SUBJECT_INFERENCE !== 'false'
    const resolved = inferenceEnabled
        ? resolveSubject({
            explicit: params.subject,
            text: params.text,
            role: params.role,
            userId: params.userId,
        })
        : (params.subject != null ? { subject: params.subject, origin: 'explicit' as const, confidence: 1 } : null)

    if (resolved == null) {
        // The one case we cannot rescue: no explicit subject, no speaker tag in
        // the text, no userId. Logged at warn because a project whose writes all
        // land here is building a corpus that search can read and no behavioural
        // surface can — exactly the failure that is otherwise invisible.
        log.warn(
            { projectId, role: params.role, hasUserId: params.userId != null },
            'observe: no subject supplied and none inferable — memory will be behaviourally invisible',
        )
    }

    const result = await memoryClient.observe(
        {
            text: params.text,
            role: params.role,
            userId: params.userId,
            agentId: params.agentId,
            sessionId: params.sessionId,
            occurredAt: params.occurredAt,
            subject: resolved?.subject,
            activityType: params.activityType,
            kgExtraction,
            platformId,
            projectId,
        },
        { platformId, projectId },
    )

    // Meter the premium KG pass only when the customer explicitly opted in
    // (true) and something was actually saved (KG runs per saved item). We meter
    // WITHOUT capping (enforce:false): the write already succeeded, so a
    // completed observe must not 402 mid-flight — the units are recorded for
    // billing, and access is governed upstream by the entitlement + the monthly
    // events cap. BYO-LLM will skip this meter entirely (issue #257); until then
    // every managed brain meters.
    if (brain?.kgExtractionEnabled === true && result.saved.length > 0) {
        await memoryQuotaService(log).chargeInference({
            platformId,
            op: InferenceOp.EXTRACT_KG,
            quantity: result.saved.length,
            enforce: false,
        })
    }

    // RUN THE DEPENDENCY PARSE ON WHAT THE ENGINE KEPT.
    //
    // The two ingest endpoints produced different graphs from the same text.
    // `POST /bulk` -> create() -> writeDepKeys gave spaCy columns and edges but
    // no GLiNER frames; `POST /observe` -> the engine gave GLiNER v2 frames and
    // raw turns but never touched the SaaS-side parser, so it produced no dep
    // columns and no dep edges at all. Neither endpoint gave both, and which
    // structure a memory ended up with depended on how it happened to be
    // written — which is not something a caller should have to know.
    //
    // Running it here makes `/observe` a superset: engine frames AND the
    // dependency triples, from one call, with no generative model involved.
    //
    // Sequential and awaited, not fire-and-forget: an observe that returns
    // before its structure exists is the same "the interesting half happens
    // later" problem that made the graph a function of cron timing. The batch
    // is small (the engine returns what it chose to keep, not every candidate),
    // and writeDepKeys already swallows its own failures — a parser outage
    // degrades to columns-less rows the backfill repairs, exactly as before.
    //
    // Derive the retrieval AXES here too, for the same reason. create() sets
    // `speaker` and `sessionKey` on every write; observe set neither, so an
    // observed memory could not be sliced by "what X said" or "that day's
    // conversation" — both of which the search path filters on. A corpus
    // ingested through observe would silently lack two axes that the same
    // corpus ingested through /bulk has, which is a difference in retrievable
    // structure masquerading as a difference in ingest endpoint.
    //
    // Both are free: the speaker leads the content ("Caroline: I went…") and
    // the session is the day the turn belongs to.
    for (const item of result.saved) {
        await writeDepKeys(item.id, item.content, log)

        const speaker = parseSpeaker(item.content)
        const sessionKey = deriveSessionKey({
            supplied: params.sessionId ?? null,
            validFrom: params.occurredAt ?? null,
        })
        if (params.brainId != null) {
            await databaseConnection().query(
                'UPDATE "clawdbot_memory_item" SET "brainId" = $2 WHERE "id" = $1',
                [item.id, params.brainId],
            )
        }
        // Stamp HOW the subject was decided. An inferred subject is a guess
        // that behaves exactly like a declared one everywhere downstream, so
        // without this there is no way to tell them apart after the fact, no
        // way to scope a correction backfill to the guesses, and no way to
        // measure whether inference is helping. It is two keys on a jsonb
        // column that is already being written.
        const subjectMeta = resolved == null ? null : JSON.stringify({
            subjectOrigin: resolved.origin,
            subjectConfidence: resolved.confidence,
        })
        if (speaker != null || sessionKey != null || subjectMeta != null) {
            // COALESCE so a later, better value is never overwritten with null,
            // and so a re-observe of the same id cannot blank an axis. The
            // jsonb MERGE (||) is deliberate for the same reason: it must not
            // clobber metadata the engine already wrote on this row.
            await databaseConnection().query(
                `UPDATE "clawdbot_memory_item"
                    SET "speaker" = COALESCE($2, "speaker"),
                        "sessionKey" = COALESCE($3, "sessionKey"),
                        "metadata" = CASE
                            WHEN $4::jsonb IS NULL THEN "metadata"
                            ELSE COALESCE("metadata", '{}'::jsonb) || $4::jsonb
                        END
                  WHERE "id" = $1`,
                [item.id, speaker, sessionKey, subjectMeta],
            )
        }
    }

    return result
}
