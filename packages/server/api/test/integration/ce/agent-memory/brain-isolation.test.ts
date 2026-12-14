import { MemoryScope, MemoryStatus, apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentMemoryService } from '../../../../src/app/chatbot/agent-memory/agent-memory-item-service'
import { memoryGraphService } from '../../../../src/app/chatbot/agent-memory/memory-graph-service'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { initializeDatabase } from '../../../../src/app/database'

/**
 * Brain isolation (Tier 1). Two brains share ONE project, plus an untagged
 * (working-memory) row. A search scoped to brainA must return ONLY brainA's
 * rows — never brainB's, never untagged — which is the guarantee that makes
 * selling a brain safe. Runs on the deterministic fallbackTextSearch path
 * (no embedding provider in .env.tests), which is one of the three search
 * sub-paths the brainId fix touches.
 *
 * We use bare apId() values for platform/project (search filters by string
 * columns, no FK join) and a stub logger — avoiding the shared mocks helper,
 * which has a pre-existing broken import in this repo.
 */
const log = {
    info() {}, error() {}, warn() {}, debug() {}, trace() {}, fatal() {}, silent() {},
    child() { return log },
} as unknown as FastifyBaseLogger

beforeAll(async () => {
    await initializeDatabase({ runMigrations: false }) // pglite runs migrations on connect
})

afterAll(async () => {
    await databaseConnection().destroy()
})

function makeItem(over: Record<string, unknown>): Record<string, unknown> {
    const now = new Date().toISOString()
    return {
        id: apId(),
        created: now,
        updated: now,
        type: 'fact',
        content: 'fox',
        importance: 5,
        confidence: 1,
        negativeRatingCount: 0,
        accessCount: 0,
        scope: MemoryScope.PROJECT,
        status: MemoryStatus.CONFIRMED,
        validFrom: now,
        learnedAt: now,
        lastAccessedAt: now,
        embedding: null, // null → deterministic fallbackTextSearch path
        brainId: null,
        ...over,
    }
}

describe('brain isolation in agentMemoryService.search()', () => {
    it('a brain-scoped read returns ONLY that brain (no other brain, no untagged)', async () => {
        const platformId = apId()
        const projectId = apId()
        const brainA = apId()
        const brainB = apId()

        const repo = databaseConnection().getRepository('clawdbot_memory_item')
        // All three share the query keyword "fox" so ONLY brainId — not keyword
        // matching — can be the discriminator.
        const aRow = makeItem({ platformId, projectId, brainId: brainA, content: 'fox belongs to brain A' })
        const bRow = makeItem({ platformId, projectId, brainId: brainB, content: 'fox belongs to brain B' })
        const untagged = makeItem({ platformId, projectId, brainId: null, content: 'fox is untagged working memory' })
        await repo.save([aRow, bRow, untagged])

        const results = await agentMemoryService(log).search({
            projectId,
            platformId,
            brainId: brainA,
            query: 'fox',
        })
        const ids = results.map((r) => r.id)

        expect(ids).toContain(aRow.id)
        expect(ids).not.toContain(bRow.id) // the cross-brain leak — must be closed
        expect(ids).not.toContain(untagged.id) // untagged workspace memory must not leak
    })

    it('an owner read (no brainId) still sees everything in the project (backward compatible)', async () => {
        const platformId = apId()
        const projectId = apId()
        const brainA = apId()

        const repo = databaseConnection().getRepository('clawdbot_memory_item')
        const aRow = makeItem({ platformId, projectId, brainId: brainA, content: 'fox tagged' })
        const untagged = makeItem({ platformId, projectId, brainId: null, content: 'fox untagged' })
        await repo.save([aRow, untagged])

        const results = await agentMemoryService(log).search({
            projectId,
            platformId,
            query: 'fox',
        })
        const ids = results.map((r) => r.id)

        expect(ids).toContain(aRow.id)
        expect(ids).toContain(untagged.id) // owner sees tagged + untagged — unchanged behavior
    })
})

/**
 * KG edge isolation (Tier 2). Two brains share one project; the same subject
 * entity has an edge in each brain. A brain-scoped graph walk must only traverse
 * THIS brain's edges — the enforcement that closes the federation-router KG leak.
 * (Entities are intentionally shared/deduped across brains, so only edges are
 * brain-scoped.)
 */
describe('brain isolation in the knowledge graph (traverseGraph edge-scoping)', () => {
    const now = new Date().toISOString()
    const past = new Date(new Date(now).getTime() - 86_400_000).toISOString()

    async function seedGraph(): Promise<{ platformId: string, projectId: string, brainA: string, brainB: string, e1: string, e2: string, e3: string }> {
        const platformId = apId()
        const projectId = apId()
        const brainA = apId()
        const brainB = apId()
        const e1 = apId(); const e2 = apId(); const e3 = apId()
        const entRepo = databaseConnection().getRepository('memory_entity')
        const edgeRepo = databaseConnection().getRepository('memory_edge')
        const ent = (id: string, name: string) => ({
            id, created: now, updated: now, platformId, projectId,
            scope: MemoryScope.PROJECT, type: 'person', canonicalName: name,
            aliases: [], validFrom: past, brainId: null,
        })
        await entRepo.save([ent(e1, 'E1'), ent(e2, 'E2'), ent(e3, 'E3')])
        const edge = (objectId: string, brainId: string, predicate: string) => ({
            id: apId(), created: now, updated: now, platformId, projectId,
            scope: MemoryScope.PROJECT, subjectId: e1, predicate, objectId,
            objectLiteral: null, weight: 1, validFrom: past, brainId,
        })
        await edgeRepo.save([
            edge(e2, brainA, 'invested_in'), // brain A's relationship
            edge(e3, brainB, 'acquired'), // brain B's relationship
        ])
        return { platformId, projectId, brainA, brainB, e1, e2, e3 }
    }

    it('a brain-scoped walk returns ONLY that brain\'s edges', async () => {
        const g = await seedGraph()
        const edges = await memoryGraphService(log).traverseGraph({
            entityId: g.e1, hops: 1, platformId: g.platformId, projectId: g.projectId, brainId: g.brainA,
        })
        const predicates = edges.map((e) => e.predicate)
        expect(predicates).toContain('invested_in') // brain A edge present
        expect(predicates).not.toContain('acquired') // brain B edge NOT leaked
        const objectIds = edges.map((e) => e.object?.id)
        expect(objectIds).toContain(g.e2)
        expect(objectIds).not.toContain(g.e3)
    })

    it('an owner walk (no brainId) traverses both brains\' edges (unchanged)', async () => {
        const g = await seedGraph()
        const edges = await memoryGraphService(log).traverseGraph({
            entityId: g.e1, hops: 1, platformId: g.platformId, projectId: g.projectId,
        })
        const predicates = edges.map((e) => e.predicate)
        expect(predicates).toContain('invested_in')
        expect(predicates).toContain('acquired')
    })
})
