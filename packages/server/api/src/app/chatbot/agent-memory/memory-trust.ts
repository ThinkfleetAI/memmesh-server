/**
 * Human-feedback trust for the retrieval scorer. Pure, zero external deps, so
 * the curve can be unit-tested without standing up the memory service.
 *
 * WHAT THIS IS FOR
 *
 * The scorer already had two signals about a memory: how relevant it looks
 * (similarity, recency, importance) and how often it gets used (Hebbian
 * reinforcement on accessCount). Both are counts. Neither carries a JUDGEMENT —
 * nothing in the score knew whether a human, having actually read the memory,
 * thought it was right.
 *
 * That signal was being collected and thrown away. `addFeedback` incremented
 * `negativeRatingCount`, compared it to a threshold of 3, and wrote a log line.
 * No status change, no score change. A user could downvote the same wrong
 * memory ten times and it would come back at the same rank forever. This module
 * is the missing consumer.
 */

/** Trust moved per upvote. */
export const TRUST_UP = 0.05

/**
 * Trust moved per downvote — deliberately twice TRUST_UP.
 *
 * "This memory is wrong" is a specific, deliberate claim. "This was fine" is
 * mostly the absence of a complaint. Treating them as equal and opposite lets a
 * handful of idle upvotes cancel a real correction, which is the failure mode
 * that matters: a memory that is actually wrong staying at rank 1 because it
 * was also useful-looking a few times.
 *
 * At 0.10, three downvotes take an unrated memory from 0.5 to 0.2 — the same
 * threshold `addFeedback` already treats as significant enough to flag for
 * human review, now with a retrieval consequence attached to it.
 */
export const TRUST_DOWN = 0.10

/** Trust of a memory nobody has rated. Maps to a multiplier of exactly 1.0. */
export const TRUST_NEUTRAL = 0.5

/**
 * Trust ceiling and floor, env-tunable.
 *
 * `AP_MEMORY_TRUST_ALPHA=0` neutralises the term entirely for a controlled
 * measurement, exactly as `AP_MEMORY_REINFORCEMENT_ALPHA=0` does for the
 * Hebbian term. Read once at module load, like the reinforcement alpha, so a
 * single search cannot see two different values.
 */
export const TRUST_ALPHA = ((): number => {
    const raw = Number(process.env.AP_MEMORY_TRUST_ALPHA ?? 0.30)
    return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 1) : 0.30
})()

/**
 * Trust in [0,1] from the two feedback counters.
 *
 *     trust = 0.5 + TRUST_UP * positive - TRUST_DOWN * negative
 *
 * Counters rather than a stored float, so the curve stays retunable without a
 * backfill over every rated row.
 */
export function computeTrust(
    positiveCount: number | null | undefined,
    negativeCount: number | null | undefined,
): number {
    const pos = Math.max(0, positiveCount ?? 0)
    const neg = Math.max(0, negativeCount ?? 0)
    const raw = TRUST_NEUTRAL + TRUST_UP * pos - TRUST_DOWN * neg
    return Math.max(0, Math.min(1, raw))
}

/**
 * Bounded multiplicative modifier for the final retrieval score:
 *
 *     multiplier = 1 + TRUST_ALPHA * (2 * trust - 1)
 *
 * trust 0.5 -> exactly 1.0; trust 1.0 -> 1 + TRUST_ALPHA; trust 0 -> 1 - TRUST_ALPHA.
 *
 * WHY MULTIPLICATIVE AND WHY HERE. The cross-encoder OVERWRITES `similarity`
 * (`blend * rerank + (1 - blend) * similarity`), which is why the dep boost
 * measured +61 questions at all@1 with rerank off and vanished with it on.
 * `computeMemoryScore` runs after both the rerank and the RRF fusion, so a term
 * applied at that point is the one place a quality prior survives the reranker.
 *
 * WHY NOT FUSED INTO RRF. RRF combines ORDERINGS. Trust is not an ordering over
 * relevance — a highly-trusted memory with nothing to do with the query would
 * sit at rank 1 of the trust list and be boosted for it. A prior belongs on the
 * score, not in the rank fusion.
 *
 * WHY THIS SHIPS ON BY DEFAULT while other retrieval changes stay flag-gated:
 * an unrated row returns exactly 1 and therefore scores bit-for-bit as it did
 * before. No benchmark corpus carries feedback, so this cannot move a benchmark
 * number in either direction. There is no A/B to run — only the question of
 * whether a downvote should do anything at all.
 */
export function trustMultiplier(
    positiveCount: number | null | undefined,
    negativeCount: number | null | undefined,
): number {
    const pos = Math.max(0, positiveCount ?? 0)
    const neg = Math.max(0, negativeCount ?? 0)
    // Short-circuited so an unrated corpus is PROVABLY untouched rather than
    // merely arithmetically untouched — no float error, no dependence on
    // TRUST_ALPHA's value.
    if (pos === 0 && neg === 0) return 1
    return 1 + TRUST_ALPHA * (2 * computeTrust(pos, neg) - 1)
}
