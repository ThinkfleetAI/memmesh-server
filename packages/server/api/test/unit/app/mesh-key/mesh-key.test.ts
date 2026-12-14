import { createHash } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * MeshKey issuance + resolution (MR-13 — runbook §13.4).
 *
 * The properties that matter:
 *   - the plaintext value is returned ONCE and never persisted (only a
 *     SHA-256 hash is), so a stolen DB row can't be replayed,
 *   - `resolve` maps a presented key → the BUYER (project + platform), which is
 *     what lets a buyer consume a brain they don't own,
 *   - unknown / malformed / revoked keys are all indistinguishable (null), so a
 *     probe can't tell a revoked key from a nonexistent one.
 */

const h = vi.hoisted(() => ({
    save: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
    getPlatformId: vi.fn(),
}))

vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({
        save: h.save,
        findOneBy: h.findOneBy,
        update: h.update,
    }),
}))
vi.mock('../../../../src/app/mesh-key/mesh-key-entity', () => ({ MeshKeyEntity: {} }))
vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: { getPlatformId: h.getPlatformId },
}))
vi.mock('../../../../src/app/helper/pagination/build-paginator', () => ({
    buildPaginator: (): Record<string, unknown> => ({
        paginate: async (): Promise<unknown> => ({ data: [], cursor: {} }),
    }),
}))
vi.mock('../../../../src/app/helper/pagination/pagination-utils', () => ({
    paginationHelper: {
        decodeCursor: (): Record<string, unknown> => ({}),
        createPage: (data: unknown): unknown => ({ data }),
    },
}))

import { meshKeyService } from '../../../../src/app/mesh-key/mesh-key-service'

const log = { warn: vi.fn() } as never

const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex')

beforeEach(() => {
    vi.clearAllMocks()
    h.save.mockImplementation(async (row: Record<string, unknown>) => ({ ...row, created: '', updated: '' }))
    // TypeORM's update() returns a promise; resolve() fire-and-forgets on it.
    h.update.mockResolvedValue({ affected: 1 })
    h.getPlatformId.mockResolvedValue('plat-buyer')
})

describe('meshKeyService.create', () => {
    it('returns the plaintext once and persists only its hash', async () => {
        const key = await meshKeyService(log).create({ projectId: 'proj-buyer', displayName: 'CI' })

        expect(key.value).toMatch(/^mk_/)
        const persisted = h.save.mock.calls[0][0]
        expect(persisted.hashedValue).toBe(sha256(key.value))
        // The secret itself is nowhere in the row.
        expect(JSON.stringify(persisted)).not.toContain(key.value.slice(3))
    })

    it('exposes a display prefix, not the secret', async () => {
        const key = await meshKeyService(log).create({ projectId: 'proj-buyer', displayName: 'CI' })

        expect(key.prefix).toBe(key.value.slice(0, 9))
        expect(key.prefix.length).toBeLessThan(key.value.length)
    })

    it('mints a distinct key each time', async () => {
        const a = await meshKeyService(log).create({ projectId: 'p', displayName: 'a' })
        const b = await meshKeyService(log).create({ projectId: 'p', displayName: 'b' })
        expect(a.value).not.toBe(b.value)
    })
})

describe('meshKeyService.resolve', () => {
    it('resolves a live key to its buyer', async () => {
        h.findOneBy.mockResolvedValue({
            id: 'mk1', projectId: 'proj-buyer', revoked: false, lastUsedAt: null,
        })

        const buyer = await meshKeyService(log).resolve('mk_secret')

        expect(buyer).toEqual({ meshKeyId: 'mk1', projectId: 'proj-buyer', platformId: 'plat-buyer' })
        // Looked up by hash — never by the plaintext.
        expect(h.findOneBy).toHaveBeenCalledWith({ hashedValue: sha256('mk_secret') })
    })

    it('returns null for a revoked key', async () => {
        h.findOneBy.mockResolvedValue({
            id: 'mk1', projectId: 'proj-buyer', revoked: true, lastUsedAt: null,
        })
        await expect(meshKeyService(log).resolve('mk_secret')).resolves.toBeNull()
    })

    it('returns null for an unknown key', async () => {
        h.findOneBy.mockResolvedValue(null)
        await expect(meshKeyService(log).resolve('mk_nope')).resolves.toBeNull()
    })

    it('rejects a malformed key without hitting the DB', async () => {
        await expect(meshKeyService(log).resolve('not-a-mesh-key')).resolves.toBeNull()
        expect(h.findOneBy).not.toHaveBeenCalled()
    })
})

describe('meshKeyService.revoke', () => {
    it('soft-deletes so the key can never be re-minted', async () => {
        h.findOneBy.mockResolvedValue({ id: 'mk1', projectId: 'proj-buyer', revoked: false, lastUsedAt: null })

        await meshKeyService(log).revoke({ id: 'mk1', projectId: 'proj-buyer' })

        expect(h.update).toHaveBeenCalledWith({ id: 'mk1', projectId: 'proj-buyer' }, { revoked: true })
    })

    it('404s another project\'s key', async () => {
        h.findOneBy.mockResolvedValue(null)
        await expect(
            meshKeyService(log).revoke({ id: 'mk1', projectId: 'proj-other' }),
        ).rejects.toThrow()
    })
})
