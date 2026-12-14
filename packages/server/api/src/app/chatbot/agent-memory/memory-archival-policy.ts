/**
 * When may an automated sweep retire a memory?
 *
 * Pure and zero-dep so the rules can be tested without a database — the whole
 * point of separating them from the sweep is that "which rows does this
 * destroy-ish operation touch" should be answerable by reading one file.
 *
 * The rules are deliberately conservative. Archiving is recoverable, but it is
 * still the only thing in the system that removes a memory from retrieval
 * without a human asking, and a sweep that is wrong is wrong quietly: nobody
 * notices a memory that stopped being retrieved.
 */

/** Confirmed and older than this (by learnedAt) before a sweep may consider it. */
export const ARCHIVE_LEARNED_DAYS = Number(
    process.env.AP_MEMORY_ARCHIVE_LEARNED_DAYS ?? 180,
)

/** …and not recalled for at least this long. */
export const ARCHIVE_UNUSED_DAYS = Number(
    process.env.AP_MEMORY_ARCHIVE_UNUSED_DAYS ?? 90,
)

export type ArchiveCandidate = {
    /** Null for a row that has genuinely never been recalled. */
    lastAccessedAt: string | Date | null
    learnedAt: string | Date | null
    accessCount: number | null
    pinned: boolean
    archivedAt: string | Date | null
    /** Only confirmed memories are sweep-eligible. */
    status: string
}

export enum ArchiveSkipReason {
    ALREADY_ARCHIVED = 'already_archived',
    PINNED = 'pinned',
    NOT_CONFIRMED = 'not_confirmed',
    TOO_RECENT = 'too_recent',
    RECENTLY_USED = 'recently_used',
}

export type ArchiveVerdict =
    | { archive: true }
    | { archive: false, reason: ArchiveSkipReason }

function toMs(v: string | Date | null): number | null {
    if (v === null) return null
    const ms = v instanceof Date ? v.getTime() : Date.parse(v)
    return Number.isFinite(ms) ? ms : null
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Should an automated sweep archive this memory?
 *
 * The five guards, and why each one is there:
 *
 * PINNED wins over everything. It is the operator's statement that this memory
 * matters regardless of what the usage numbers say, and the numbers are exactly
 * what is wrong about a memory that is important but rarely needed — a
 * compliance rule, an incident post-mortem, the one procedure for a quarterly
 * task. Automation must never overrule it. A human archiving by hand still can.
 *
 * NOT CONFIRMED is skipped because a pending row is already in the steward
 * queue waiting for a decision, and a rejected or superseded one is not being
 * retrieved anyway. Sweeping pending rows would silently empty the review queue
 * — the automation would be resolving, by timeout, exactly the questions a
 * human was asked to answer.
 *
 * TOO RECENT and RECENTLY USED are the two halves of the actual staleness test,
 * kept separate so the skip reason says which one saved the row.
 *
 * THE NEVER-USED GRACE FLOOR is the subtle one. `lastAccessedAt` is NOT NULL
 * and is stamped at creation, so a memory nobody has ever recalled carries a
 * lastAccessedAt that is really its birthday. Testing that value against the
 * unused-days window would archive a never-recalled memory purely for having
 * been written 90 days ago — while a memory recalled once on day 89 survives.
 * That is backwards as a usage signal and it is worst exactly where it matters:
 * a freshly imported corpus, where nothing has been recalled yet because
 * nothing has been searched yet.
 *
 * So a never-recalled row is judged on `learnedAt` age ALONE, and has to clear
 * the same age bar as everything else. Zero recalls is absence of evidence, not
 * evidence of uselessness.
 */
export function shouldArchive(
    m: ArchiveCandidate,
    nowMs: number,
): ArchiveVerdict {
    if (m.archivedAt !== null) {
        return { archive: false, reason: ArchiveSkipReason.ALREADY_ARCHIVED }
    }
    if (m.pinned) {
        return { archive: false, reason: ArchiveSkipReason.PINNED }
    }
    if (m.status !== 'confirmed') {
        return { archive: false, reason: ArchiveSkipReason.NOT_CONFIRMED }
    }

    const learnedMs = toMs(m.learnedAt)
    // A row with no usable learnedAt cannot be shown to be old, so it is not
    // archived. Fail toward keeping.
    if (learnedMs === null) {
        return { archive: false, reason: ArchiveSkipReason.TOO_RECENT }
    }
    const ageDays = (nowMs - learnedMs) / DAY_MS
    if (ageDays < ARCHIVE_LEARNED_DAYS) {
        return { archive: false, reason: ArchiveSkipReason.TOO_RECENT }
    }

    const accessCount = Math.max(0, m.accessCount ?? 0)
    const lastUsedMs = toMs(m.lastAccessedAt)

    if (accessCount === 0) {
        // Never recalled: judged on age alone, and it has already cleared the
        // age bar above. lastAccessedAt is ignored here precisely because a
        // never-used row's value for it is an artifact of when it was written,
        // not of anyone using it.
        return { archive: true }
    }

    if (lastUsedMs === null) {
        // Recalled at least once but carrying no timestamp — inconsistent
        // state. Fail toward keeping.
        return { archive: false, reason: ArchiveSkipReason.RECENTLY_USED }
    }
    const unusedDays = (nowMs - lastUsedMs) / DAY_MS
    if (unusedDays < ARCHIVE_UNUSED_DAYS) {
        return { archive: false, reason: ArchiveSkipReason.RECENTLY_USED }
    }

    return { archive: true }
}
