import {
    DO_NOT_CAPTURE_PROMPT_RULES,
    FailureMemoryMetadata,
    LearningRejectionReason,
    MemoryImpact,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    ProceduralMemoryMetadata,
    renderFailureContent,
    renderProcedureContent,
    shouldCaptureLearning,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { litellmComplete } from '../../helper/llm/litellm'
import { agentMemoryService } from './agent-memory-item-service'

/**
 * Learn from an agent WORK session — what to do next time, and what not to.
 *
 * HOW THIS DIFFERS FROM `session-extraction-service`
 *
 * That service mines a *conversation* for facts about people: who owns what,
 * what happened when. Its unit of value is a true statement, and its failure
 * mode is missing one.
 *
 * This one mines a *work* session — an agent solving a problem with tools — for
 * reusable method. Its unit of value is a PROCEDURE ("this is how this class of
 * task is done here") or a FAILURE ("this approach is a dead end, and here is
 * the mechanism"). Both are things our corpus has almost none of: memory today
 * is overwhelmingly positive factual examples, so the search tree only ever
 * gets wider, and nothing we store tells a model how to do anything.
 *
 * The two need different prompts because they have opposite failure modes. A
 * missed fact costs one answer. A wrong durable RULE gets retrieved, injected,
 * and believed on every future session in that domain — "the browser tools do
 * not work", written during an afternoon when a dependency was missing, is
 * still shaping behaviour months after somebody fixed it.
 *
 * WHY IT RETURNS WITHOUT WRITING
 *
 * Same contract as `extractSession`, and for the same reason: this produces
 * rows that will be injected into future prompts as instructions, so a caller
 * has to be able to look at them first. Every candidate carries the verdict
 * that admitted it and every rejection carries the phrase it died on, because a
 * learning loop that silently discards everything the model proposes is
 * indistinguishable from one that is working.
 */

const MODEL = (): string =>
    process.env.AP_MEMORY_SESSION_LEARNING_MODEL ?? 'claude-haiku-4-5'

/**
 * Off by default. This writes rows that become instructions, and it costs an
 * LLM call per session — neither is something to switch on globally by
 * accident. Mirrors `AP_MEMORY_SESSION_EXTRACT`.
 */
export function sessionLearningEnabled(): boolean {
    return process.env.AP_MEMORY_SESSION_LEARNING === 'true'
}

/** Cap on turns handed to one call, matching the fact-extraction path. */
const MAX_TURNS = 60

/** Marker on `category` (portable and queryable) so a run can find its own output. */
export const SESSION_LEARNING_CATEGORY = 'session-learning'

/** Bumped when the prompt or the capture policy changes shape. */
export const SESSION_LEARNING_VERSION = 1

/** Cap on candidates accepted from one session. */
const MAX_CANDIDATES = 6

export type LearningCandidate =
    | { kind: 'procedure', meta: ProceduralMemoryMetadata, content: string }
    | { kind: 'failure', meta: FailureMemoryMetadata, content: string }

export type LearningRejection = {
    kind: 'procedure' | 'failure'
    /** What the model proposed, so a mis-tuned rule is findable rather than merely suspected. */
    proposed: string
    reason: LearningRejectionReason
    evidence: string
}

export type SessionLearning = {
    candidates: LearningCandidate[]
    rejected: LearningRejection[]
}

export type LearningTurn = { role: string, content: string }

export function buildLearningPrompt(): string {
    return [
        'You review a completed agent work session and decide what — if anything —',
        'is worth storing as durable, reusable method.',
        '',
        'Return STRICT JSON, no prose, no code fence:',
        '{',
        '  "procedures": [',
        '    { "goal": "...", "whenToUse": "...", "steps": [{"text": "...", "pitfall": "..."}],',
        '      "failureModes": ["..."] }',
        '  ],',
        '  "failures": [',
        '    { "attempted": "...", "whyItFailed": "...", "whenToUse": "...", "insteadTry": "..." }',
        '  ]',
        '}',
        '',
        'CAPTURE a procedure when:',
        '  - A multi-step approach emerged that a future session on the same CLASS',
        '    of task would want. Class-level, not this-task-level.',
        '  - The user corrected the approach, the sequence, or the style. A',
        '    correction is first-class signal: encode it as an explicit step or a',
        '    pitfall so the next session starts already knowing.',
        '  - A non-trivial technique, workaround, or debugging path was found AND',
        '    confirmed to work.',
        '',
        'CAPTURE a failure when an approach was genuinely tried, genuinely did not',
        'work, and you can state the MECHANISM of why. A failure entry prunes a',
        'branch a future session would otherwise re-walk. "It broke" is not a',
        'mechanism. If you also know what did work, put it in insteadTry — a pruned',
        'branch plus a pointer to the live one is worth far more than the prune.',
        '',
        DO_NOT_CAPTURE_PROMPT_RULES,
        '',
        'Write for a reader who was not present. A step that only makes sense if',
        'you watched this session happen is not reusable.',
        '',
        `Return at most ${MAX_CANDIDATES} items in total across both lists. Prefer`,
        'fewer and richer. An empty {"procedures": [], "failures": []} is a normal,',
        'correct answer.',
    ].join('\n')
}

function asTrimmedString(v: unknown): string {
    return typeof v === 'string' ? v.trim() : ''
}

/** Model output is untrusted: it may be fenced, prefixed, truncated, or wrong-shaped. */
export function parseLearning(raw: string): SessionLearning {
    const empty: SessionLearning = { candidates: [], rejected: [] }
    if (!raw) return empty

    let text = raw.trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end <= start) return empty
    text = text.slice(start, end + 1)

    let parsed: { procedures?: unknown, failures?: unknown }
    try {
        parsed = JSON.parse(text) as { procedures?: unknown, failures?: unknown }
    }
    catch {
        return empty
    }

    const candidates: LearningCandidate[] = []
    const rejected: LearningRejection[] = []

    const procedures = Array.isArray(parsed.procedures) ? parsed.procedures : []
    for (const p of procedures) {
        const rec = (p ?? {}) as Record<string, unknown>
        const goal = asTrimmedString(rec.goal)
        const rawSteps = Array.isArray(rec.steps) ? rec.steps : []
        const steps = rawSteps
            .map((s) => {
                const sr = (s ?? {}) as Record<string, unknown>
                const stepText = asTrimmedString(sr.text)
                const pitfall = asTrimmedString(sr.pitfall)
                return stepText ? { text: stepText, ...(pitfall ? { pitfall } : {}) } : null
            })
            .filter((s): s is { text: string, pitfall?: string } => s !== null)
        // A goal with no steps is a wish, not a procedure. Dropped silently:
        // this is a malformed response, not a policy rejection, and mixing the
        // two would make the rejection log useless for tuning the policy.
        if (!goal || steps.length === 0) continue

        const whenToUse = asTrimmedString(rec.whenToUse)
        const failureModes = (Array.isArray(rec.failureModes) ? rec.failureModes : [])
            .map(asTrimmedString)
            .filter((f) => f.length > 0)
        const meta: ProceduralMemoryMetadata = {
            goal,
            steps,
            ...(whenToUse ? { whenToUse } : {}),
            ...(failureModes.length > 0 ? { failureModes } : {}),
        }
        const content = renderProcedureContent(meta)
        // Policy is applied to the RENDERED text, not the goal alone. The
        // disqualifying phrase almost always lives in a step or a failure mode
        // — "none of these worked, check manually" is never in the title.
        const verdict = shouldCaptureLearning(content)
        if (verdict.capture) candidates.push({ kind: 'procedure', meta, content })
        else {
            rejected.push({
                kind: 'procedure', proposed: content,
                reason: verdict.reason, evidence: verdict.evidence,
            })
        }
    }

    const failures = Array.isArray(parsed.failures) ? parsed.failures : []
    for (const f of failures) {
        const rec = (f ?? {}) as Record<string, unknown>
        const attempted = asTrimmedString(rec.attempted)
        const whyItFailed = asTrimmedString(rec.whyItFailed)
        // Both are required by the type, and `whyItFailed` is the whole value:
        // "we tried X and it broke" prunes nothing a future session can use.
        if (!attempted || !whyItFailed) continue

        const whenToUse = asTrimmedString(rec.whenToUse)
        const insteadTry = asTrimmedString(rec.insteadTry)
        const meta: FailureMemoryMetadata = {
            attempted,
            whyItFailed,
            ...(whenToUse ? { whenToUse } : {}),
            ...(insteadTry ? { insteadTry } : {}),
        }
        const content = renderFailureContent(meta)
        const verdict = shouldCaptureLearning(content, { isFailureMemory: true })
        if (verdict.capture) candidates.push({ kind: 'failure', meta, content })
        else {
            rejected.push({
                kind: 'failure', proposed: content,
                reason: verdict.reason, evidence: verdict.evidence,
            })
        }
    }

    return { candidates: candidates.slice(0, MAX_CANDIDATES), rejected }
}

/**
 * Review one completed work session. Returns candidates and rejections without
 * writing either.
 *
 * Fail-soft in both directions: an LLM error yields no candidates rather than
 * an exception, because a learning pass must never be able to fail the session
 * it is learning from.
 */
export async function extractSessionLearning(params: {
    turns: LearningTurn[]
    log: FastifyBaseLogger
    /** Correlates the rejection log with the session it came from. */
    sessionKey?: string
}): Promise<SessionLearning> {
    const { log } = params
    const turns = params.turns.slice(0, MAX_TURNS)
    if (turns.length === 0) return { candidates: [], rejected: [] }

    const transcript = turns
        .map((t, i) => `[${i}] ${t.role}: ${t.content}`)
        .join('\n')

    let raw = ''
    try {
        raw = await litellmComplete({
            log,
            systemPrompt: buildLearningPrompt(),
            userPrompt: `COMPLETED WORK SESSION:\n${transcript}`,
            maxTokens: 2000,
            temperature: 0.1,
            model: MODEL(),
            // A whole session is far more input than the helper's 15s default.
            timeoutMs: 120_000,
        })
    }
    catch (err) {
        log.warn({ err, sessionKey: params.sessionKey }, 'session learning extraction failed')
        return { candidates: [], rejected: [] }
    }

    const out = parseLearning(raw)
    if (out.rejected.length > 0) {
        // Logged at info, not debug. A policy that rejects everything the model
        // proposes looks exactly like a model that proposes nothing, and the
        // difference is the whole question when tuning the capture rules.
        log.info({
            sessionKey: params.sessionKey,
            accepted: out.candidates.length,
            rejected: out.rejected.map((r) => ({ reason: r.reason, evidence: r.evidence })),
        }, 'session learning: candidates refused by capture policy')
    }
    return out
}

/**
 * Persist accepted candidates as memory items.
 *
 * EVERY ROW LANDS PENDING, DELIBERATELY.
 *
 * A confirmed PROCEDURE or FAILURE is not a fact sitting in a corpus — it is an
 * instruction that gets retrieved and injected into a future model's prompt as
 * method. Auto-confirming those would let one bad session teach the system
 * something wrong and have it repeat that lesson unprompted, to everyone, until
 * a human happened to notice.
 *
 * PENDING is reached through the existing route rather than a new one:
 * `determineInitialStatus` sends HIGH-impact INFERRED items to review, and
 * these are HIGH-impact by definition. `listPendingReview` then files them
 * under `induced_procedure`, which is the review lane that already asks the
 * right question — "is this how we actually do this?" rather than "is this
 * true?".
 *
 * Fail-soft per item: one bad write must not sink the batch, for the same
 * reason the auto-brain writer works this way. A learning pass is a background
 * nicety and must never be able to fail the work it is learning from.
 */
export async function persistSessionLearning(params: {
    candidates: LearningCandidate[]
    projectId: string | null
    platformId: string
    brainId?: string
    sessionKey?: string
    log: FastifyBaseLogger
}): Promise<{ procedures: number, failures: number, failed: number }> {
    const { candidates, projectId, platformId, brainId, sessionKey, log } = params
    const counts = { procedures: 0, failures: 0, failed: 0 }

    for (const c of candidates) {
        try {
            await agentMemoryService(log).create({
                projectId,
                platformId,
                request: {
                    ...(brainId !== undefined ? { brainId } : {}),
                    ...(sessionKey !== undefined ? { sessionKey } : {}),
                    type: c.kind === 'procedure' ? MemoryItemType.PROCEDURE : MemoryItemType.FAILURE,
                    content: c.content,
                    category: SESSION_LEARNING_CATEGORY,
                    scope: MemoryScope.PROJECT,
                    importance: 7,
                    // INFERRED, not USER_STATED: the system wrote this, and the
                    // provenance should say so. Combined with HIGH impact this
                    // is what routes the row to the review queue.
                    source: MemoryItemSource.INFERRED,
                    impact: MemoryImpact.HIGH,
                    metadata: {
                        ...c.meta,
                        sessionLearning: true,
                        sessionLearningVersion: SESSION_LEARNING_VERSION,
                    },
                },
            })
            if (c.kind === 'procedure') counts.procedures++
            else counts.failures++
        }
        catch (err) {
            counts.failed++
            log.warn({ err, kind: c.kind, sessionKey }, 'session learning: item save failed')
        }
    }

    return counts
}

