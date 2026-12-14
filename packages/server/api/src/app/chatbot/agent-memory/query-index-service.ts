import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'

/**
 * doc2query — generate the QUESTIONS a memory answers and index those too.
 *
 * The failure this addresses is not storage and not ranking. Of the gold
 * memories retrieval never reaches, 100% ARE in the store and 73 of 88 come
 * back at RANK 1 when queried with their own text. The question just does not
 * look like the memory:
 *
 *     Q:    "When did John resume playing drums in his adulthood?"
 *     gold: "I've been playing for a month now, it's been tough but fun."
 *
 * Indexing generated questions puts a representation of the memory into
 * QUESTION space, where the asker already is.
 *
 * Chosen over query-side rewriting (HyDE) as the primary because of WHERE the
 * cost lands. HyDE spends an LLM call before every search — measured at 668ms
 * with gpt-4.1-mini — and it cannot be confined to the queries that need it:
 * five different confidence signals were measured against 1,531 questions and
 * the best managed 1.93x lift, because retrieval does not know when it has
 * failed. doc2query spends the same call ONCE per memory at write time and
 * adds nothing to any query. The two are complementary, not redundant (73 of
 * 88 combined versus 58 for the best single), so HyDE remains worth offering —
 * but only doc2query is free at query time.
 */

/**
 * Generation model, resolved through the LiteLLM gateway.
 *
 * MUST be a model the gateway actually serves — it proxies a fixed catalogue,
 * and an unlisted name returns 400 "Invalid model name" per memory, which the
 * per-memory catch turns into a backfill that reports success and generates
 * nothing.
 *
 * claude-haiku-4-5 rather than the gpt-4.1-mini this was measured on, because
 * gpt-4.1-mini is not in the gateway catalogue. That costs nothing here: for
 * doc2query the two are level (generated question closer than the memory text
 * on 59 of 88 versus 58; mean similarity 0.551 vs 0.564). Model choice matters
 * for HyDE, where terseness drives retrieval and gpt-4.1-mini clearly won
 * (reaches 43 vs 35) — it does not matter for this.
 */
const MODEL = (): string => process.env.AP_MEMORY_DOC2QUERY_MODEL ?? 'claude-haiku-4-5'

export const doc2queryEnabled = (): boolean =>
    process.env.AP_MEMORY_DOC2QUERY_ENABLED === 'true'

/**
 * How many questions to generate per memory.
 *
 * Not a free dial: every generated question is a row that competes in the same
 * vector space as every other memory's questions. More questions means more
 * ways to find the right memory AND more ways to surface the wrong one, and
 * the probe that motivated this feature could not measure the second half — it
 * generated questions for GOLD memories only, so it is an upper bound that
 * ignores the noise the technique adds at corpus scale. Start conservative.
 */
const perMemory = (): number =>
    Math.min(8, Math.max(1, Number(process.env.AP_MEMORY_DOC2QUERY_N ?? 5)))

/**
 * Written the way people actually ask months later, which is the entire point.
 * A generator that echoes the memory's own vocabulary produces questions that
 * only match queries the plain embedding already matched, and buys nothing.
 *
 * The 'no placeholders' line is not decorative: an earlier version of this
 * prompt emitted, verbatim, "I volunteered at that organization from
 * [month year] to [month year]" — a template that embeds near nothing real.
 */
const PROMPT = (n: number): string =>
    'You are given one line from a personal conversation that was stored as a memory.\n' +
    `Write the ${n} questions someone might later ask that THIS line answers.\n` +
    'Write them the way a person actually asks months later, using the words they ' +
    "would use then — someone asks 'what car does he drive', not 'what vehicle was acquired'.\n" +
    'Ask about the concrete facts in the line: who, what, when, where, how many.\n' +
    'Never write a placeholder like [month year] or [name].\n' +
    'One question per line. No numbering, no preamble.'

export type GeneratedQuestion = {
    question: string
    embedding: number[] | null
}

/**
 * Parse the model's lines into questions.
 *
 * Deliberately strict about the question mark: the model occasionally prefixes
 * a sentence of commentary, and indexing that would put a STATEMENT into the
 * question index — the exact confusion this feature exists to remove.
 */
export function parseGeneratedQuestions(raw: string, limit: number): string[] {
    const seen = new Set<string>()
    const out: string[] = []
    for (const line of (raw ?? '').split('\n')) {
        const q = line.replace(/^[\d.)\-\s]+/, '').trim()
        if (q.length < 8 || !q.includes('?')) continue
        const key = q.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(q)
        if (out.length >= limit) break
    }
    return out
}

/**
 * Replace the indexed questions for one memory.
 *
 * DELETE-then-INSERT rather than append, so regenerating with a better model
 * cannot leave the old generation's rows behind competing with the new ones.
 */
export async function replaceQuestionsForMemory(params: {
    memoryId: string
    platformId: string
    projectId: string | null
    brainId: string | null
    questions: GeneratedQuestion[]
    generator: string
    log: FastifyBaseLogger
}): Promise<number> {
    const { memoryId, platformId, projectId, brainId, questions, generator, log } = params
    const ds = databaseConnection()
    const usable = questions.filter((q) => q.embedding != null && q.question.trim().length > 0)
    try {
        await ds.transaction(async (tx) => {
            await tx.query('DELETE FROM "memory_query_index" WHERE "memoryId" = $1', [memoryId])
            for (const q of usable) {
                await tx.query(
                    `INSERT INTO "memory_query_index"
                       ("id", "memoryId", "platformId", "projectId", "brainId",
                        "question", "embedding", "generator")
                     VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8)`,
                    [apId(), memoryId, platformId, projectId, brainId,
                        q.question, `[${q.embedding!.join(',')}]`, generator],
                )
            }
        })
        return usable.length
    }
    catch (err) {
        // Never fail a write because an enrichment index could not be updated.
        // A memory with no generated questions is simply retrieved the way it
        // is today.
        log.warn({ err, memoryId }, 'doc2query index update failed — memory stored without it')
        return 0
    }
}

export const doc2queryModel = MODEL
export const doc2queryPerMemory = perMemory
export const doc2queryPrompt = PROMPT
