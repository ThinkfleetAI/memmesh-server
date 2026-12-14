/**
 * OAuth Integration Config Tests
 *
 * Tests the hierarchical credential resolution:
 * Platform-wide defaults (projectId=NULL) → Project-specific overrides
 *
 * This is the core of "set globally, override locally" like Composio does.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the repo and encryption
const mockFindOneBy = vi.fn()
const mockUpsert = vi.fn()
const mockDelete = vi.fn()
const mockQuery = vi.fn()

vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => () => ({
        findOneBy: mockFindOneBy,
        upsert: mockUpsert,
        delete: mockDelete,
        createQueryBuilder: vi.fn(() => ({
            where: vi.fn().mockReturnThis(),
            andWhere: vi.fn().mockReturnThis(),
        })),
    }),
}))

vi.mock('../../../../src/app/helper/encryption', () => ({
    encryptUtils: {
        encryptString: vi.fn((s: string) => Promise.resolve(`encrypted:${s}`)),
        decryptString: vi.fn((s: string) => Promise.resolve(s.replace('encrypted:', ''))),
    },
}))

vi.mock('../../../../src/app/database/database-connection', () => ({
    databaseConnection: () => ({
        query: mockQuery,
    }),
}))

// Import after mocks
const { integrationConfigService } = await import('../../../../src/app/integration-config/integration-config.service')

const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() } as any
const service = integrationConfigService(log)

describe('Integration Config Service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    describe('getWithSecret - Hierarchical Resolution', () => {

        it('returns project-specific config when it exists', async () => {
            mockFindOneBy.mockResolvedValueOnce({
                id: 'cfg-project',
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'google',
                clientId: 'project-client-id',
                clientSecret: 'encrypted:project-secret',
                scopes: ['email', 'calendar'],
                additionalConfig: {},
                enabled: true,
            })

            const result = await service.getWithSecret({
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'google',
            })

            expect(result).not.toBeNull()
            expect(result!.clientId).toBe('project-client-id')
            expect(result!.clientSecret).toBe('project-secret')
            expect(result!.scopes).toEqual(['email', 'calendar'])

            // Should have tried project-specific first
            expect(mockFindOneBy).toHaveBeenCalledTimes(1)
            expect(mockFindOneBy).toHaveBeenCalledWith({
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'google',
                enabled: true,
            })
        })

        it('falls back to platform default when no project-specific config', async () => {
            // First call: project-specific → not found
            mockFindOneBy.mockResolvedValueOnce(null)
            // Second call: platform default → found
            mockFindOneBy.mockResolvedValueOnce({
                id: 'cfg-platform',
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'google',
                clientId: 'platform-client-id',
                clientSecret: 'encrypted:platform-secret',
                scopes: ['email'],
                additionalConfig: {},
                enabled: true,
            })

            const result = await service.getWithSecret({
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'google',
            })

            expect(result).not.toBeNull()
            expect(result!.clientId).toBe('platform-client-id')
            expect(result!.clientSecret).toBe('platform-secret')

            // Should have tried project first, then platform
            expect(mockFindOneBy).toHaveBeenCalledTimes(2)
        })

        it('returns null when no config exists at any level', async () => {
            mockFindOneBy.mockResolvedValue(null)

            const result = await service.getWithSecret({
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'stripe',
            })

            expect(result).toBeNull()
        })

        it('project config takes priority even when platform config exists', async () => {
            // Project-specific config found on first call
            mockFindOneBy.mockResolvedValueOnce({
                id: 'cfg-project',
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'slack',
                clientId: 'team-specific-client',
                clientSecret: 'encrypted:team-secret',
                scopes: ['channels:read', 'chat:write'],
                additionalConfig: {},
                enabled: true,
            })

            const result = await service.getWithSecret({
                platformId: 'plat-1',
                projectId: 'proj-1',
                providerSlug: 'slack',
            })

            expect(result!.clientId).toBe('team-specific-client')
            // Should NOT have queried platform default since project config was found
            expect(mockFindOneBy).toHaveBeenCalledTimes(1)
        })

        it('platform-only lookup when projectId is null', async () => {
            mockFindOneBy.mockResolvedValueOnce({
                id: 'cfg-platform',
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'github',
                clientId: 'global-github-client',
                clientSecret: 'encrypted:global-secret',
                scopes: null,
                additionalConfig: {},
                enabled: true,
            })

            const result = await service.getWithSecret({
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'github',
            })

            expect(result!.clientId).toBe('global-github-client')
            // With null projectId, should skip project lookup and go straight to platform
            expect(mockFindOneBy).toHaveBeenCalledTimes(1)
        })
    })

    describe('upsert', () => {
        it('encrypts clientSecret before storage', async () => {
            mockFindOneBy.mockResolvedValueOnce(null) // No existing config
            mockUpsert.mockResolvedValueOnce(undefined)
            mockFindOneBy.mockResolvedValueOnce({ // getById after upsert
                id: 'new-id',
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'google',
                clientId: 'my-client',
                enabled: true,
            })

            await service.upsert({
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'google',
                clientId: 'my-client',
                clientSecret: 'my-super-secret',
            })

            const upsertCall = mockUpsert.mock.calls[0][0]
            expect(upsertCall.clientSecret).toBe('encrypted:my-super-secret')
            expect(upsertCall.clientId).toBe('my-client')
            expect(upsertCall.providerSlug).toBe('google')
        })

        it('updates existing config by providerSlug', async () => {
            mockFindOneBy.mockResolvedValueOnce({ id: 'existing-id' }) // Found existing
            mockUpsert.mockResolvedValueOnce(undefined)
            mockFindOneBy.mockResolvedValueOnce({ id: 'existing-id', clientId: 'updated' }) // getById

            await service.upsert({
                platformId: 'plat-1',
                projectId: null,
                providerSlug: 'google',
                clientId: 'updated-client',
                clientSecret: 'new-secret',
            })

            const upsertCall = mockUpsert.mock.calls[0][0]
            expect(upsertCall.id).toBe('existing-id') // Reuses existing ID
        })
    })

    describe('getConnectionCounts', () => {
        it('counts connections with @activepieces/provider- prefix', async () => {
            mockQuery.mockResolvedValueOnce([
                { pieceName: '@activepieces/provider-google', count: '5' },
                { pieceName: '@activepieces/provider-slack', count: '3' },
            ])

            const counts = await service.getConnectionCounts({
                platformId: 'plat-1',
                projectId: 'proj-1',
            })

            expect(counts).toEqual({ google: 5, slack: 3 })
        })

        it('returns empty object when no connections exist', async () => {
            mockQuery.mockResolvedValueOnce([])

            const counts = await service.getConnectionCounts({
                platformId: 'plat-1',
                projectId: 'proj-1',
            })

            expect(counts).toEqual({})
        })
    })
})
