import { ActivepiecesError, BrainStatus, BrainVisibility, ErrorCode } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Brain consumption membership rule (MR-11 — brainService.resolveForConsumption).
 *
 * A key entitled to brain A reaches A, is rejected for brain B:
 *   - owner (caller project owns the brain) → allowed,
 *   - public (PUBLISHED + PUBLIC) → allowed,
 *   - anything else → AUTHORIZATION,
 *   - missing brain → ENTITY_NOT_FOUND.
 * The returned tenant routes tools to the brain's backing (owner) store.
 *
 * The repo, entity, project service, and pagination helpers are mocked so this
 * is a pure unit test (no DB, no network).
 */

const h = vi.hoisted(() => ({
    findOneBy: vi.fn(),
    getPlatformId: vi.fn(),
    assertEntitledCode: vi.fn(),
}))

vi.mock('../../../../src/app/chatbot/agent-memory/billing/memory-quota.service', () => ({
    memoryQuotaService: () => ({ assertEntitledCode: h.assertEntitledCode }),
}))

vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({ findOneBy: h.findOneBy }),
}))
vi.mock('../../../../src/app/brain/brain-entity', () => ({ BrainEntity: {} }))
vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: { getPlatformId: h.getPlatformId },
}))
vi.mock('../../../../src/app/helper/pagination/build-paginator', () => ({
    buildPaginator: (): Record<string, unknown> => ({ paginate: async (): Promise<unknown> => ({ data: [], cursor: {} }) }),
}))
vi.mock('../../../../src/app/helper/pagination/pagination-utils', () => ({
    paginationHelper: { decodeCursor: (): Record<string, unknown> => ({}), createPage: (data: unknown): unknown => ({ data }) },
}))

import { brainService } from '../../../../src/app/brain/brain-service'

const log = {} as never

function brainRow(over: Record<string, unknown>): Record<string, unknown> {
    return {
        id: 'b1',
        projectId: 'proj-owner',
        externalId: 'sec-edgar-financials',
        name: 'SEC EDGAR',
        domain: null,
        brainInterface: 'v1',
        version: '1.0.0',
        visibility: BrainVisibility.PRIVATE,
        status: BrainStatus.DRAFT,
        rightsAttested: false,
        card: null,
        created: '',
        updated: '',
        ...over,
    }
}

async function expectErrorCode(promise: Promise<unknown>, code: ErrorCode): Promise<void> {
    try {
        await promise
        throw new Error(`expected ${code}, but the call resolved`)
    }
    catch (err) {
        expect(err).toBeInstanceOf(ActivepiecesError)
        expect((err as ActivepiecesError).error.code).toBe(code)
    }
}

describe('brain consumption membership rule', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.getPlatformId.mockResolvedValue('plat-owner')
    })

    it('allows the owner and routes to the brain backing tenant', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ projectId: 'proj-caller' }))
        const res = await brainService(log).resolveForConsumption({ brainId: 'b1', callerProjectId: 'proj-caller', callerPlatformId: 'plat-caller' })
        expect(res.tenant).toEqual({ platformId: 'plat-owner', projectId: 'proj-caller' })
        expect(res.brain.externalId).toBe('sec-edgar-financials')
    })

    it('allows a PUBLISHED + PUBLIC brain from another project', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ projectId: 'proj-owner', status: BrainStatus.PUBLISHED, visibility: BrainVisibility.PUBLIC }))
        const res = await brainService(log).resolveForConsumption({ brainId: 'b1', callerProjectId: 'proj-caller', callerPlatformId: 'plat-caller' })
        expect(res.tenant).toEqual({ platformId: 'plat-owner', projectId: 'proj-owner' })
    })

    it('rejects another project\'s private brain', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ projectId: 'proj-owner', status: BrainStatus.DRAFT, visibility: BrainVisibility.PRIVATE }))
        await expectErrorCode(
            brainService(log).resolveForConsumption({ brainId: 'b1', callerProjectId: 'proj-caller', callerPlatformId: 'plat-caller' }),
            ErrorCode.AUTHORIZATION,
        )
    })

    it('rejects a published-but-unlisted brain from another project', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ projectId: 'proj-owner', status: BrainStatus.PUBLISHED, visibility: BrainVisibility.UNLISTED }))
        await expectErrorCode(
            brainService(log).resolveForConsumption({ brainId: 'b1', callerProjectId: 'proj-caller', callerPlatformId: 'plat-caller' }),
            ErrorCode.AUTHORIZATION,
        )
    })

    it('404s when the brain does not exist', async () => {
        h.findOneBy.mockResolvedValue(null)
        await expectErrorCode(
            brainService(log).resolveForConsumption({ brainId: 'missing', callerProjectId: 'proj-caller', callerPlatformId: 'plat-caller' }),
            ErrorCode.ENTITY_NOT_FOUND,
        )
    })
})
