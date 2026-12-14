import {
    BrainStatus,
    BrainVisibility,
    ChecklistMemoryMetadata,
    CreateBrainRequest,
    DecompositionMemoryMetadata,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    MemoryStatus,
    ProceduralMemoryMetadata,
    renderChecklistContent,
    renderDecompositionContent,
    renderProcedureContent,
    UpdateBrainRequest,
} from '@activepieces/shared'
import { generateText } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { brainRepository, brainService } from '../../brain/brain-service'
import { databaseConnection } from '../../database/database-connection'
import { projectService } from '../../project/project-service'
import { agentMemoryService } from './agent-memory-item-service'
import { agentLLMProvider } from './local-llm-stubs'

/**
 * Auto-learned specialized brains — v1 (issue #181).
 *
 * The inductive, corpus-grounded cousin of `scripts/induce-brain-reasoning.ts`,
 * moved server-side so it can run on a schedule instead of by hand. Per opted-in
 * project it:
 *
 *   1. samples the project's own most-important stored memories (facts /
 *      observations / insights — NOT the reasoning items it previously wrote,
 *      to avoid a feedback loop),
 *   2. induces ~10-20 REASONING memories (procedure / checklist / decomposition)
 *      grounded on that sample, via `agentLLMProvider` (the induction prompt is
 *      ported from induce-brain-reasoning.ts), and saves them as memory items,
 *   3. creates-or-updates ONE DRAFT brain for the project from the resulting
 *      memory, with an honest coverage card computed by `computeBrainCoverage`.
 *
 * Hard rules (from the issue):
 *   - ONE learned brain per project. Domain CLUSTERING into multiple brains is
 *     PHASE 2 and deliberately not attempted here.
 *   - Never auto-published. The brain stays DRAFT + PRIVATE for human review.
 *   - Opt-in per project; the scheduled job is additionally env-gated OFF.
 *
 * Design note: like the consolidator, this lives in its own inspectable file
 * because it MUTATES the memory store (writes induced items) and the brain
 * catalog. Everything destructive it does should be reviewable in one place.
 *
 * Idempotency + fail-soft: re-running within `refreshAfterDays` of the last
 * induction skips the (paid) LLM pass and just refreshes the brain card, so a
 * tight tick can't run up cost or unboundedly duplicate reasoning items. LLM
 * failures degrade to zero induced items — the brain is still created/updated
 * from whatever memory already exists, exactly like the easy-brain on-ramp.
 */

/** Marker written to both `category` (portable, queryable) and `metadata` on
 *  every induced item, so re-runs can find and count prior output. */
const AUTO_BRAIN_CATEGORY = 'auto-brain'
const AUTO_BRAIN_VERSION = 1

const DEFAULT_INDUCE_COUNT = 15
const DEFAULT_GROUNDING_SAMPLE = 40
const DEFAULT_REFRESH_AFTER_DAYS = 7
// Below this many fresh auto-brain items we re-induce even inside the refresh
// window — an aborted/low-yield earlier run shouldn't leave the brain starved.
const REINDUCE_FLOOR = 8

// Grounding is drawn from durable knowledge, never from the reasoning layer
// this service itself produces (that would compound its own noise).
const GROUNDING_TYPES: MemoryItemType[] = [
    MemoryItemType.FACT,
    MemoryItemType.OBSERVATION,
    MemoryItemType.INSIGHT,
    MemoryItemType.PREFERENCE,
    MemoryItemType.RULE,
    MemoryItemType.SUMMARY,
]

const REASONING_TYPES = new Set<string>([
    MemoryItemType.PROCEDURE,
    MemoryItemType.CHECKLIST,
    MemoryItemType.DECOMPOSITION,
])

export type AutoBrainInducedCounts = {
    procedures: number
    checklists: number
    decompositions: number
    total: number
}

export type AutoBrainResult = {
    projectId: string
    /** The DRAFT brain id (null only when there was nothing to build). */
    brainId: string | null
    brainExternalId: string
    status: BrainStatus | null
    /** 'created' | 'updated' | 'skipped-no-memory'. */
    action: 'created' | 'updated' | 'skipped-no-memory'
    /** Newly induced reasoning items this run (0 when skipped or on LLM failure). */
    induced: AutoBrainInducedCounts
    /** True when the LLM induction pass was skipped (fresh output already exists). */
    inductionSkipped: boolean
    /** Coverage snapshot written to the brain card. */
    coverage: {
        subjects: number
        facts: number
        reasoning: { procedures: number, checklists: number, decompositions: number, total: number }
    }
    /** How many grounding memories the induction was fed. */
    groundingSampled: number
}

export const autoBrainService = (log: FastifyBaseLogger) => ({
    /**
     * Build (or refresh) the ONE auto-learned DRAFT brain for a project.
     *
     * Safe to call on demand (admin endpoint) or on a schedule. Never throws on
     * an LLM failure; DB errors propagate so the caller (the tick loop) can log
     * and continue to the next project.
     */
    async buildForProject(params: {
        projectId: string
        platformId: string
        /** How many reasoning items to ask the LLM for. Default 15. */
        induceCount?: number
        /** Force the LLM pass even if fresh output exists. Default false. */
        force?: boolean
    }): Promise<AutoBrainResult> {
        const { projectId, platformId } = params
        const induceCount = clamp(params.induceCount ?? DEFAULT_INDUCE_COUNT, 1, 30)
        const externalId = autoBrainExternalId(projectId)

        // 1. Sample the project's durable memory to ground the induction. If the
        //    project holds no usable memory at all, there is nothing to learn —
        //    bail without touching the catalog.
        const grounding = await sampleGrounding(log, { projectId, platformId })
        const existing = await brainRepository().findOneBy({ projectId, externalId })

        if (grounding.contents.length === 0 && existing == null) {
            log.info({ projectId }, 'auto-brain: project has no groundable memory, nothing to build')
            return {
                projectId,
                brainId: null,
                brainExternalId: externalId,
                status: null,
                action: 'skipped-no-memory',
                induced: emptyCounts(),
                inductionSkipped: true,
                coverage: { subjects: 0, facts: 0, reasoning: emptyCounts() },
                groundingSampled: 0,
            }
        }

        // 2. Decide whether to run the (paid) induction pass. Skip it when a
        //    fresh-enough batch already exists, unless forced.
        const priorAuto = await priorAutoBrainStats(log, { projectId, platformId })
        const freshEnough =
            priorAuto.count >= REINDUCE_FLOOR &&
            priorAuto.lastCreatedMs != null &&
            Date.now() - priorAuto.lastCreatedMs < DEFAULT_REFRESH_AFTER_DAYS * 86_400_000
        const shouldInduce = params.force === true || !freshEnough

        let induced = emptyCounts()
        if (shouldInduce && grounding.contents.length > 0) {
            induced = await induceAndSave(log, {
                projectId,
                platformId,
                domainHint: grounding.domainHint,
                facts: grounding.contents,
                count: induceCount,
            })
        }

        // 3. Compute honest coverage over the (now updated) project memory.
        const coverage = await agentMemoryService(log).computeBrainCoverage({ platformId, projectId })

        // 4. Create or update the ONE DRAFT brain. Status/visibility never leave
        //    DRAFT/PRIVATE here — publishing is a deliberate human step.
        const project = await projectService.getOne(projectId).catch(() => null)
        const name = project?.displayName
            ? `Learned: ${project.displayName}`
            : `Learned brain (${projectId})`
        const card = {
            provenance: [{ source: `project:${projectId}`, license: 'proprietary' }],
            coverage: {
                subjects: coverage.subjects,
                facts: coverage.facts,
                reasoning: coverage.reasoning,
                freshness: new Date().toISOString(),
            },
        }

        let brainId: string
        let action: 'created' | 'updated'
        if (existing == null) {
            const request: CreateBrainRequest = {
                externalId,
                name,
                version: '0.1.0',
                visibility: BrainVisibility.PRIVATE,
                card,
            }
            const brain = await brainService(log).create({ projectId, request })
            brainId = brain.id
            action = 'created'
        }
        else {
            const request: UpdateBrainRequest = { name, card }
            const brain = await brainService(log).update({ id: existing.id, projectId, request })
            brainId = brain.id
            action = 'updated'
        }

        log.info(
            {
                projectId,
                brainId,
                action,
                inductionSkipped: !shouldInduce,
                induced: induced.total,
                coverage,
            },
            'auto-brain: build complete (DRAFT, not published)',
        )

        return {
            projectId,
            brainId,
            brainExternalId: externalId,
            status: BrainStatus.DRAFT,
            action,
            induced,
            inductionSkipped: !shouldInduce,
            coverage,
            groundingSampled: grounding.contents.length,
        }
    },
})

/** Deterministic per-project slug for the one learned brain. */
export function autoBrainExternalId(projectId: string): string {
    return `learned-${projectId}`
}

// ─── Grounding ───────────────────────────────────────────────────────

async function sampleGrounding(
    log: FastifyBaseLogger,
    params: { projectId: string, platformId: string },
): Promise<{ contents: string[], domainHint: string | undefined }> {
    // Pull a batch of the most important confirmed memories, then keep only the
    // durable-knowledge types (drop the reasoning layer we ourselves write).
    const rows = await agentMemoryService(log).list({
        projectId: params.projectId,
        platformId: params.platformId,
        status: MemoryStatus.CONFIRMED,
        limit: DEFAULT_GROUNDING_SAMPLE * 3,
        actor: 'auto-brain',
    })

    const usable = rows.filter((r) => !REASONING_TYPES.has(r.type) && r.content?.trim())
    const contents = usable
        .map((r) => r.content.trim())
        .slice(0, DEFAULT_GROUNDING_SAMPLE)

    // Cheap domain hint: the most common non-empty category among the sample.
    const categoryCounts = new Map<string, number>()
    for (const r of usable) {
        const c = r.category?.trim()
        if (c) categoryCounts.set(c, (categoryCounts.get(c) ?? 0) + 1)
    }
    const domainHint = [...categoryCounts.entries()]
        .sort((a, b) => b[1] - a[1])[0]?.[0]

    return { contents, domainHint }
}

async function priorAutoBrainStats(
    log: FastifyBaseLogger,
    params: { projectId: string, platformId: string },
): Promise<{ count: number, lastCreatedMs: number | null }> {
    try {
        const ds = databaseConnection()
        const rows = await ds.query(
            `SELECT COUNT(*) AS cnt, MAX("created") AS last_created
             FROM "clawdbot_memory_item"
             WHERE "platformId" = $1
               AND "projectId" = $2
               AND "category" = $3
               AND "status" <> 'rejected'`,
            [params.platformId, params.projectId, AUTO_BRAIN_CATEGORY],
        ) as Array<{ cnt: string | number, last_created: string | Date | null }>
        const row = rows[0]
        const count = row ? Number(row.cnt) : 0
        const lastCreatedMs = row?.last_created ? new Date(row.last_created).getTime() : null
        return { count, lastCreatedMs: Number.isNaN(lastCreatedMs as number) ? null : lastCreatedMs }
    }
    catch (err) {
        // A stats failure must not block a build — worst case we re-induce.
        log.warn({ err, projectId: params.projectId }, 'auto-brain: prior-stats query failed, treating as none')
        return { count: 0, lastCreatedMs: null }
    }
}

// ─── LLM induction (ported from scripts/induce-brain-reasoning.ts) ───

// Kept close to the script's prompt so the two paths produce the same shapes.
const SYSTEM_PROMPT =
    'You are a senior domain expert building the REASONING layer of a specialized ' +
    'knowledge base. Given sample facts from a project\'s memory, you produce ' +
    'reusable reasoning memories that let a small model reason like an expert on ' +
    'this material — NOT more facts. Three kinds:\n' +
    '- "procedure": how to DO a recurring task (goal, ordered steps, per-step ' +
    'pitfalls, failure modes).\n' +
    '- "checklist": what to VERIFY before trusting an answer (purpose, checks with ' +
    'a rationale each).\n' +
    '- "decomposition": how to BREAK DOWN a class of question (goal, ordered ' +
    'sub-problems with a hint each, a synthesis rule).\n' +
    'Return STRICT JSON only: {"items":[ ... ]}. Each item is one of:\n' +
    '{"type":"procedure","goal":"...","whenToUse":"...","steps":[{"text":"...",' +
    '"pitfall":"..."}],"failureModes":["..."]}\n' +
    '{"type":"checklist","purpose":"...","whenToUse":"...","checks":[{"text":"...",' +
    '"rationale":"..."}]}\n' +
    '{"type":"decomposition","goal":"...","whenToUse":"...","subProblems":[{"text":' +
    '"...","hint":"..."}],"synthesis":"..."}\n' +
    'Make each memory genuinely reusable across many questions, specific enough to ' +
    'be actionable, and grounded in the provided facts. Aim for a mix of all three ' +
    'kinds. Output no commentary, no markdown.'

type InducedItem = {
    type: 'procedure' | 'checklist' | 'decomposition'
    [k: string]: unknown
}

async function induceAndSave(
    log: FastifyBaseLogger,
    params: {
        projectId: string
        platformId: string
        domainHint: string | undefined
        facts: string[]
        count: number
    },
): Promise<AutoBrainInducedCounts> {
    const items = await callInduceLlm(log, params)
    const counts = emptyCounts()

    for (const it of items) {
        const built = toReasoningItem(it)
        if (built == null) continue
        try {
            await agentMemoryService(log).create({
                projectId: params.projectId,
                platformId: params.platformId,
                request: {
                    content: built.content,
                    type: built.type,
                    category: AUTO_BRAIN_CATEGORY,
                    scope: MemoryScope.PROJECT,
                    importance: 7,
                    // INFERRED: honestly attributes these to the system, not a
                    // human. High-impact inferred items land PENDING (a review
                    // gate); low-impact auto-confirm. Either way they count in
                    // coverage — the DRAFT brain is the review surface.
                    source: MemoryItemSource.INFERRED,
                    metadata: {
                        ...built.metadata,
                        autoBrain: true,
                        autoBrainVersion: AUTO_BRAIN_VERSION,
                    },
                },
            })
            if (built.type === MemoryItemType.PROCEDURE) counts.procedures++
            else if (built.type === MemoryItemType.CHECKLIST) counts.checklists++
            else if (built.type === MemoryItemType.DECOMPOSITION) counts.decompositions++
            counts.total++
        }
        catch (err) {
            // One bad write shouldn't sink the batch.
            log.warn({ err, projectId: params.projectId, type: built.type }, 'auto-brain: induced item save failed')
        }
    }

    return counts
}

async function callInduceLlm(
    log: FastifyBaseLogger,
    params: { platformId: string, domainHint: string | undefined, facts: string[], count: number },
): Promise<InducedItem[]> {
    if (params.facts.length === 0) return []

    const domainLine = params.domainHint
        ? `Domain (inferred from the memory): ${params.domainHint}\n\n`
        : ''
    const grounding = params.facts.slice(0, DEFAULT_GROUNDING_SAMPLE).map((f) => `- ${f}`).join('\n')
    const user =
        `${domainLine}Produce ${params.count} reasoning memories (a mix of procedure, ` +
        `checklist, and decomposition) grounded in the facts below.\n\n` +
        `Sample facts from this project's memory:\n${grounding}`

    let resultText: string
    try {
        const config = await agentLLMProvider(log).resolveConfig({
            platformId: params.platformId,
            aiProvider: 'anthropic',
            modelName: 'claude-haiku-4-5-20251001',
            temperature: 0.3,
            maxTokens: 4096,
            maxSteps: 1,
        })
        const model = agentLLMProvider(log).buildModel(config)
        const result = await generateText({
            model,
            system: SYSTEM_PROMPT,
            messages: [{ role: 'user', content: user }],
            maxOutputTokens: 4096,
        })
        resultText = result.text.trim()
    }
    catch (err) {
        // LLM disabled/unavailable → degrade to zero induced items. The build
        // still refreshes the brain card from existing memory.
        log.warn({ err }, 'auto-brain: induction LLM call failed, inducing nothing this run')
        return []
    }

    const cleaned = resultText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()

    let parsed: unknown
    try {
        parsed = JSON.parse(cleaned)
    }
    catch (err) {
        log.warn({ err, preview: cleaned.slice(0, 200) }, 'auto-brain: induction JSON parse failed')
        return []
    }
    const itemsRaw = (parsed as { items?: unknown })?.items
    if (!Array.isArray(itemsRaw)) return []

    return itemsRaw.filter(
        (x): x is InducedItem =>
            typeof x === 'object' &&
            x !== null &&
            (['procedure', 'checklist', 'decomposition'] as string[]).includes(
                (x as { type?: unknown }).type as string,
            ),
    )
}

type BuiltReasoningItem = {
    type: MemoryItemType.PROCEDURE | MemoryItemType.CHECKLIST | MemoryItemType.DECOMPOSITION
    content: string
    metadata: Record<string, unknown>
}

/** Turn one induced item into a saveable reasoning memory, rendering `content`
 *  from its structured metadata. Returns null when malformed (skipped). */
function toReasoningItem(it: InducedItem): BuiltReasoningItem | null {
    if (it.type === 'procedure') {
        const raw = it as unknown as ProceduralMemoryMetadata
        if (!raw.goal?.trim() || !Array.isArray(raw.steps) || raw.steps.length === 0) return null
        const metadata: ProceduralMemoryMetadata = {
            goal: raw.goal.trim(),
            whenToUse: raw.whenToUse?.trim() || undefined,
            steps: raw.steps
                .filter((s) => s?.text?.trim())
                .map((s) => ({ text: s.text.trim(), pitfall: s.pitfall?.trim() || undefined })),
            failureModes: (raw.failureModes ?? []).map((f) => f.trim()).filter(Boolean),
        }
        if (metadata.steps.length === 0) return null
        return {
            type: MemoryItemType.PROCEDURE,
            content: renderProcedureContent(metadata),
            metadata: metadata as unknown as Record<string, unknown>,
        }
    }
    if (it.type === 'checklist') {
        const raw = it as unknown as ChecklistMemoryMetadata
        if (!raw.purpose?.trim() || !Array.isArray(raw.checks) || raw.checks.length === 0) return null
        const metadata: ChecklistMemoryMetadata = {
            purpose: raw.purpose.trim(),
            whenToUse: raw.whenToUse?.trim() || undefined,
            checks: raw.checks
                .filter((c) => c?.text?.trim())
                .map((c) => ({ text: c.text.trim(), rationale: c.rationale?.trim() || undefined })),
        }
        if (metadata.checks.length === 0) return null
        return {
            type: MemoryItemType.CHECKLIST,
            content: renderChecklistContent(metadata),
            metadata: metadata as unknown as Record<string, unknown>,
        }
    }
    if (it.type === 'decomposition') {
        const raw = it as unknown as DecompositionMemoryMetadata
        if (!raw.goal?.trim() || !Array.isArray(raw.subProblems) || raw.subProblems.length === 0) return null
        const metadata: DecompositionMemoryMetadata = {
            goal: raw.goal.trim(),
            whenToUse: raw.whenToUse?.trim() || undefined,
            subProblems: raw.subProblems
                .filter((s) => s?.text?.trim())
                .map((s) => ({ text: s.text.trim(), hint: s.hint?.trim() || undefined })),
            synthesis: raw.synthesis?.trim() || undefined,
        }
        if (metadata.subProblems.length === 0) return null
        return {
            type: MemoryItemType.DECOMPOSITION,
            content: renderDecompositionContent(metadata),
            metadata: metadata as unknown as Record<string, unknown>,
        }
    }
    return null
}

// ─── small helpers ───────────────────────────────────────────────────

function emptyCounts(): AutoBrainInducedCounts {
    return { procedures: 0, checklists: 0, decompositions: 0, total: 0 }
}

function clamp(n: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, n))
}
