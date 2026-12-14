import { describe, expect, it } from 'vitest'

import {
    ARCHIVE_LEARNED_DAYS,
    ARCHIVE_UNUSED_DAYS,
    ArchiveCandidate,
    ArchiveSkipReason,
    shouldArchive,
} from '../../../src/app/chatbot/agent-memory/memory-archival-policy'

const NOW = Date.parse('2026-08-25T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const daysAgo = (n: number): string => new Date(NOW - n * DAY).toISOString()

function candidate(over: Partial<ArchiveCandidate> = {}): ArchiveCandidate {
    return {
        status: 'confirmed',
        learnedAt: daysAgo(ARCHIVE_LEARNED_DAYS + 30),
        lastAccessedAt: daysAgo(ARCHIVE_UNUSED_DAYS + 30),
        accessCount: 5,
        pinned: false,
        archivedAt: null,
        ...over,
    }
}

function skipReason(over: Partial<ArchiveCandidate>): ArchiveSkipReason | null {
    const v = shouldArchive(candidate(over), NOW)
    return v.archive ? null : v.reason
}

describe('shouldArchive — the only thing that removes a memory without being asked', () => {
    it('archives a confirmed memory that is old and long-unrecalled', () => {
        expect(shouldArchive(candidate(), NOW).archive).toBe(true)
    })

    it('never archives a pinned memory, however stale', () => {
        // The case pin exists for is the memory that matters BECAUSE it is
        // rarely needed — a compliance rule, an incident post-mortem, the
        // procedure for a quarterly task. Usage counts are exactly the wrong
        // signal there, and without the exemption the sweep comes for those
        // first.
        expect(skipReason({ pinned: true })).toBe(ArchiveSkipReason.PINNED)
        expect(skipReason({
            pinned: true,
            learnedAt: daysAgo(3650),
            lastAccessedAt: daysAgo(3650),
            accessCount: 0,
        })).toBe(ArchiveSkipReason.PINNED)
    })

    it('never sweeps a pending memory', () => {
        // A pending row is in the steward queue waiting for a human decision.
        // Sweeping it would resolve, by timeout, exactly the question a person
        // was asked to answer — and it would do it by making the row invisible
        // rather than by deciding it.
        expect(skipReason({ status: 'pending' })).toBe(ArchiveSkipReason.NOT_CONFIRMED)
        expect(skipReason({ status: 'superseded' })).toBe(ArchiveSkipReason.NOT_CONFIRMED)
        expect(skipReason({ status: 'rejected' })).toBe(ArchiveSkipReason.NOT_CONFIRMED)
    })

    it('is idempotent — an already-archived row is not re-archived', () => {
        expect(skipReason({ archivedAt: daysAgo(5) })).toBe(ArchiveSkipReason.ALREADY_ARCHIVED)
    })

    it('respects both halves of the staleness test independently', () => {
        // Young enough, regardless of use.
        expect(skipReason({ learnedAt: daysAgo(ARCHIVE_LEARNED_DAYS - 1) }))
            .toBe(ArchiveSkipReason.TOO_RECENT)
        // Old, but recalled recently.
        expect(skipReason({ lastAccessedAt: daysAgo(ARCHIVE_UNUSED_DAYS - 1) }))
            .toBe(ArchiveSkipReason.RECENTLY_USED)
        // The skip reason says WHICH guard saved it, which is what makes a
        // mis-tuned threshold diagnosable from a sweep's dry-run output.
        expect(skipReason({ learnedAt: daysAgo(ARCHIVE_LEARNED_DAYS - 1) }))
            .not.toBe(skipReason({ lastAccessedAt: daysAgo(ARCHIVE_UNUSED_DAYS - 1) }))
    })

    it('judges a NEVER-recalled memory on age alone', () => {
        // `lastAccessedAt` is NOT NULL and stamped at creation, so a memory
        // nobody has recalled carries a lastAccessedAt that is really its
        // birthday. Testing that against the unused-days window would retire a
        // freshly imported corpus for not having been searched yet.
        //
        // Young and never recalled: kept, even though its lastAccessedAt is
        // well past the unused window would suggest.
        expect(shouldArchive(candidate({
            accessCount: 0,
            learnedAt: daysAgo(ARCHIVE_LEARNED_DAYS - 1),
            lastAccessedAt: daysAgo(ARCHIVE_LEARNED_DAYS - 1),
        }), NOW).archive).toBe(false)

        // Old and never recalled: the strongest archive candidate there is.
        expect(shouldArchive(candidate({
            accessCount: 0,
            learnedAt: daysAgo(ARCHIVE_LEARNED_DAYS + 1),
            lastAccessedAt: daysAgo(ARCHIVE_LEARNED_DAYS + 1),
        }), NOW).archive).toBe(true)
    })

    it('fails toward KEEPING on unusable or inconsistent timestamps', () => {
        // A sweep that is wrong is wrong quietly: nobody notices a memory that
        // stopped being retrieved. So every ambiguous case keeps the row.
        expect(skipReason({ learnedAt: null })).toBe(ArchiveSkipReason.TOO_RECENT)
        expect(skipReason({ learnedAt: 'not-a-date' })).toBe(ArchiveSkipReason.TOO_RECENT)
        // Recalled at least once but carrying no timestamp — inconsistent.
        expect(skipReason({ accessCount: 3, lastAccessedAt: null }))
            .toBe(ArchiveSkipReason.RECENTLY_USED)
        expect(skipReason({ accessCount: 3, lastAccessedAt: 'garbage' }))
            .toBe(ArchiveSkipReason.RECENTLY_USED)
    })

    it('accepts Date objects as well as ISO strings', () => {
        // Rows come back from the driver as Dates on some paths and strings on
        // others, and a policy that silently disagreed with itself depending on
        // the caller would be the worst possible bug here.
        expect(shouldArchive(candidate({
            learnedAt: new Date(NOW - (ARCHIVE_LEARNED_DAYS + 30) * DAY),
            lastAccessedAt: new Date(NOW - (ARCHIVE_UNUSED_DAYS + 30) * DAY),
        }), NOW).archive).toBe(true)
    })

    it('applies guards in priority order', () => {
        // A row that trips several guards reports the most important one, so a
        // dry run's skip histogram is readable rather than arbitrary.
        expect(skipReason({ pinned: true, status: 'pending', archivedAt: daysAgo(1) }))
            .toBe(ArchiveSkipReason.ALREADY_ARCHIVED)
        expect(skipReason({ pinned: true, status: 'pending' }))
            .toBe(ArchiveSkipReason.PINNED)
    })
})
