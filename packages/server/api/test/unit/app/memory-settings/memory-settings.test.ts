import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Per-project fine-tuning defaults (memorySettingsService).
 *
 * The contract the call sites depend on:
 *   - `get` returns {} when the project has never been tuned (so every
 *     `req.body.x ?? settings.y?.x` falls through to the engine default),
 *   - `set` shallow-merges per knob group — patching one group must not wipe
 *     another, and patching one key in a group must not wipe its siblings,
 *   - reads are memoized, and `set` invalidates the memo (otherwise a save
 *     wouldn't be visible for up to the TTL).
 *
 * The DB is mocked, so this is a pure unit test.
 */

const h = vi.hoisted(() => ({ query: vi.fn() }))

vi.mock('../../../../src/app/database/database-connection', () => ({
    databaseConnection: () => ({ query: h.query }),
}))

const { memorySettingsService } = await import(
    '../../../../src/app/memory-settings/memory-settings.service'
)

/** Distinct project id per test — the service memoizes reads by projectId. */
let seq = 0
const nextProject = (): string => `proj-${++seq}`

/** Next `get`/`load` resolves to this project.metadata payload. */
const stubMetadata = (metadata: unknown): void => {
    h.query.mockResolvedValueOnce([{ metadata }])
}

describe('memorySettingsService', () => {
    beforeEach(() => {
        h.query.mockReset()
    })

    it('returns {} for a project that has never been tuned', async () => {
        const projectId = nextProject()
        stubMetadata(null)

        await expect(memorySettingsService.get(projectId)).resolves.toEqual({})
    })

    it('returns the stored settings', async () => {
        const projectId = nextProject()
        stubMetadata({ memorySettings: { predict: { horizonDays: 90 } } })

        await expect(memorySettingsService.get(projectId)).resolves.toEqual({
            predict: { horizonDays: 90 },
        })
    })

    it('memoizes reads, and set() invalidates the memo', async () => {
        const projectId = nextProject()
        stubMetadata({ memorySettings: { predict: { horizonDays: 90 } } })

        await memorySettingsService.get(projectId)
        await memorySettingsService.get(projectId)
        // Second get() served from the memo — still one SELECT.
        expect(h.query).toHaveBeenCalledTimes(1)

        stubMetadata({ memorySettings: { predict: { horizonDays: 90 } } }) // set()'s own load
        h.query.mockResolvedValueOnce([]) // the UPDATE
        await memorySettingsService.set(projectId, { predict: { horizonDays: 7 } })

        stubMetadata({ memorySettings: { predict: { horizonDays: 7 } } })
        await expect(memorySettingsService.get(projectId)).resolves.toEqual({
            predict: { horizonDays: 7 },
        })
    })

    it('shallow-merges the patch per knob group', async () => {
        const projectId = nextProject()
        stubMetadata({
            memorySettings: {
                predict: { horizonDays: 90, limit: 50 },
                retrieval: { useHybrid: false },
            },
        })
        h.query.mockResolvedValueOnce([]) // the UPDATE

        const merged = await memorySettingsService.set(projectId, {
            predict: { horizonDays: 7 },              // sibling `limit` survives
            consolidate: { threshold: 0.8 },          // new group
        })

        expect(merged).toEqual({
            predict: { horizonDays: 7, limit: 50 },
            context: {},
            retrieval: { useHybrid: false },          // untouched group survives
            consolidate: { threshold: 0.8 },
        })
    })
})
