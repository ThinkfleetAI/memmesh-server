import { computeTrust } from './memory-trust'

/**
 * Recompute a memory's CONFIDENCE from accumulated evidence.
 *
 * WHAT WAS BROKEN
 *
 * `confidence` is a real column, it defaults to 1.0, it is filtered on by the
 * token budgeter (`confidenceThreshold`, default 0.7) and it was written once
 * at ingest and never touched again. A fact asserted once in passing and a
 * fact independently restated nine times and upvoted by three people carried
 * the identical 1.0 forever. That makes the column decorative: everything
 * passes every threshold, so the threshold selects nothing.
 *
 * WHY IT IS EVIDENCE-ADJUSTED AND NOT RECOMPUTED FROM SCRATCH
 *
 * The obvious design — derive confidence purely from evidence, base 0.5 — is
 * wrong here and would be a data-loss event. Every existing row sits at 1.0,
 * most rows will never accumulate any evidence at all, and a from-scratch pass
 * would silently move the entire corpus to 0.5 and drop all of it below the
 * budgeter's 0.7 filter. Memory that is still in the database but no longer
 * reaches the context window is indistinguishable from deleted memory to
 * everyone except the person reading the table.
 *
 * So this ADJUSTS from the current value and only ever runs on rows that have
 * actual evidence attached. A row nobody restated and nobody rated is returned
 * unchanged, by construction rather than by arithmetic accident.
 *
 * WHY CORROBORATION SATURATES
 *
 * The second independent restatement of a fact is strong evidence. The ninth
 * is nearly none — and in a memory corpus it is usually not independent at
 * all, but the same source observed nine times, which is exactly the shape
 * dedup exists to collapse. Letting corroboration grow without bound would
 * hand maximum confidence to whatever is most repetitive rather than whatever
 * is most true.
 */

/** Confidence added per independent corroborating restatement. */
export const CORROBORATION_STEP = 0.06

/** Corroborations counted past this add nothing. See the saturation note. */
export const CORROBORATION_CAP = 4

/**
 * How much of the ±1.0 human-judgement range reaches confidence.
 *
 * Feedback is the strongest signal available — a person read the memory and
 * said it was right or wrong — so it outweighs corroboration per unit. Capped
 * below 1.0 because ratings are sparse and one downvote should not zero a fact
 * that fifty retrievals depended on.
 */
export const FEEDBACK_WEIGHT = 0.4

/**
 * Confidence below which a HUMAN-CONFIRMED memory cannot be pushed by this
 * pass. A person explicitly confirmed the fact; automated evidence may temper
 * that, but it may not overrule it into invisibility. Sits above the token
 * budgeter's 0.7 default filter on purpose — a confirmed memory must keep
 * reaching the context window.
 */
export const HUMAN_CONFIRMED_FLOOR = 0.75

/**
 * Absolute floor. Never 0: a zero-confidence row is filtered out of every
 * retrieval arm and is functionally deleted, and deletion is a decision for a
 * human or a retention policy, not for a nightly recompute.
 */
export const CONFIDENCE_FLOOR = 0.05

export type ConfidenceInput = {
    /** The value stored on the row today. */
    current: number
    /**
     * Independent restatements of substantially the same fact elsewhere in the
     * corpus (near-duplicate partners above the corroboration threshold).
     */
    corroborations: number
    positiveRatings: number
    negativeRatings: number
    /** `confirmedByUserId IS NOT NULL` — a person explicitly confirmed this. */
    humanConfirmed: boolean
}

/**
 * True when this row carries any evidence at all. Rows that don't are skipped
 * entirely rather than being multiplied by 1.0, so an un-evidenced corpus is
 * PROVABLY untouched — the same reasoning that short-circuits trustMultiplier.
 */
export function hasEvidence(input: Pick<ConfidenceInput, 'corroborations' | 'positiveRatings' | 'negativeRatings'>): boolean {
    return (input.corroborations ?? 0) > 0
        || (input.positiveRatings ?? 0) > 0
        || (input.negativeRatings ?? 0) > 0
}

export function recomputeConfidence(input: ConfidenceInput): number {
    const current = Number.isFinite(input.current) ? input.current : 1
    if (!hasEvidence(input)) return clamp(current, CONFIDENCE_FLOOR, 1)

    const corroborations = Math.max(0, Math.floor(input.corroborations ?? 0))
    const corroborationBonus = CORROBORATION_STEP * Math.min(corroborations, CORROBORATION_CAP)

    // computeTrust returns [0,1] centred on 0.5 for unrated. Re-centre to
    // [-1,+1] so an unrated memory contributes exactly zero, then scale.
    const trust = computeTrust(input.positiveRatings, input.negativeRatings)
    const feedbackDelta = (trust - 0.5) * 2 * FEEDBACK_WEIGHT

    const raw = current + corroborationBonus + feedbackDelta
    const floor = input.humanConfirmed ? HUMAN_CONFIRMED_FLOOR : CONFIDENCE_FLOOR
    return clamp(raw, floor, 1)
}

function clamp(v: number, lo: number, hi: number): number {
    if (!Number.isFinite(v)) return hi
    return Math.max(lo, Math.min(hi, v))
}
