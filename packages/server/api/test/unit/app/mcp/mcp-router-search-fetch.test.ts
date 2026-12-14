import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The federation router's web-client surface (mcp-service.buildRouterServer).
 *
 * Three things are pinned here, all of which are load-bearing for connecting
 * ChatGPT / Claude web to MemMesh:
 *
 *   1. `search` + `fetch` exist and return ChatGPT's documented JSON shapes.
 *      Research mode looks these up BY NAME and ignores a connector without
 *      them, so a rename silently breaks the integration with no error anywhere.
 *   2. `fetch` is BRAIN-scoped, not project-scoped. `agentMemoryService.getOne`
 *      only checks platform + project, but entitlement here is per brain — and
 *      one seller project can host brains this key never bought. Without the
 *      re-check, `fetch` would read across that boundary given a raw id.
 *   3. The router can WRITE. OAuth is only accepted on the router and brain
 *      endpoints, so if the router were read-only no web client could ever save
 *      a memory, and the cross-platform round trip would not exist.
 *
 * Everything the router touches is mocked: pure unit, no DB or network.
 */

const h = vi.hoisted(() => ({
    assertWithinMeterLimit: vi.fn(),
    trackUsage: vi.fn(),
    chargeInference: vi.fn(),
    recordCall: vi.fn(),
    search: vi.fn(),
    getOne: vi.fn(),
    observeThroughEngine: vi.fn(),
    resolveCrossBrainEntities: vi.fn(),
    toolHandlers: new Map<string, (args: unknown) => Promise<ToolResult>>(),
}))

type ToolResult = { content: Array<{ type: string, text: string }> }

vi.mock('../../../../src/app/marketplace/brain-usage.service', () => ({
    brainUsageService: (): Record<string, unknown> => ({ recordCall: h.recordCall }),
}))
vi.mock('../../../../src/app/chatbot/agent-memory/billing/memory-quota.service', () => ({
    memoryQuotaService: (): Record<string, unknown> => ({
        assertEntitled: vi.fn(),
        assertWithinMeterLimit: h.assertWithinMeterLimit,
        trackUsage: h.trackUsage,
        chargeInference: h.chargeInference,
    }),
}))
vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({}),
}))
vi.mock('../../../../src/app/mcp/mcp-entity', () => ({ McpServerEntity: {} }))
vi.mock('../../../../src/app/mcp/mcp-external-server-service', () => ({
    mcpExternalServerService: (): Record<string, unknown> => ({ list: async (): Promise<unknown[]> => [] }),
}))
vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: { getOneOrThrow: async (): Promise<{ platformId: string }> => ({ platformId: 'plat-1' }) },
}))
vi.mock('../../../../src/app/chatbot/agent-memory/agent-memory-item-service', () => ({
    agentMemoryService: (): Record<string, unknown> => ({
        search: h.search,
        getOne: h.getOne,
        create: vi.fn(),
        delete: vi.fn(),
        update: vi.fn(),
    }),
}))
vi.mock('../../../../src/app/chatbot/agent-memory/observe-through-engine', () => ({
    observeThroughEngine: h.observeThroughEngine,
}))
vi.mock('../../../../src/app/memory-client', () => ({
    memoryClient: { predict: vi.fn(), buildContext: vi.fn(), getHealthProfile: vi.fn(), getCohortHealthRisk: vi.fn() },
}))
vi.mock('../../../../src/app/mcp/cross-brain-resolver', () => ({
    resolveCrossBrainEntities: h.resolveCrossBrainEntities,
    formatCrossBrainLinks: (): string => '',
}))
vi.mock('../../../../src/app/mcp/cross-brain-graph', () => ({
    federatedEntityGraph: vi.fn(),
    formatFederatedGraph: (): string => '',
}))

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
    McpServer: class {
        tool(
            name: string,
            _desc: string,
            _schema: unknown,
            _annotations: unknown,
            handler: (args: unknown) => Promise<ToolResult>,
        ): void {
            h.toolHandlers.set(name, handler)
        }
        async connect(): Promise<void> {}
        async close(): Promise<void> {}
    },
}))

import { mcpServerService } from '../../../../src/app/mcp/mcp-service'

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never
const buyer = { projectId: 'buyer-proj', platformId: 'buyer-plat' }

/** One entitled brain, owned by a SELLER project that also hosts other brains. */
const boughtBrain = {
    brain: { id: 'brain-bought', externalId: 'acme-support', projectId: 'seller-proj', pricingModel: undefined },
    tenant: { platformId: 'seller-plat', projectId: 'seller-proj' },
    relation: 'purchased' as const,
}
/** The buyer's own memory, injected as a fan-out node. */
const selfBrain = {
    brain: { id: 'brain-self', externalId: 'self', projectId: 'buyer-proj', pricingModel: undefined },
    tenant: { platformId: 'buyer-plat', projectId: 'buyer-proj' },
    relation: 'self' as const,
}

async function buildRouter(brains: unknown[]): Promise<void> {
    h.toolHandlers.clear()
    await mcpServerService(log).buildRouterServer({ buyer, brains } as never)
}

function handlerFor(name: string): (args: unknown) => Promise<ToolResult> {
    const fn = h.toolHandlers.get(name)
    if (fn === undefined) {
        throw new Error(`tool ${name} was not registered on the router`)
    }
    return fn
}

function parse(result: ToolResult): Record<string, unknown> {
    return JSON.parse(result.content[0].text) as Record<string, unknown>
}

describe('router: ChatGPT search/fetch contract', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.assertWithinMeterLimit.mockResolvedValue(undefined)
        h.trackUsage.mockReturnValue(undefined)
        h.chargeInference.mockResolvedValue(1)
        h.recordCall.mockResolvedValue(undefined)
        h.resolveCrossBrainEntities.mockResolvedValue([])
        h.search.mockResolvedValue([])
    })

    it('registers the tools ChatGPT research mode requires, by exact name', async () => {
        await buildRouter([selfBrain])
        expect(h.toolHandlers.has('search')).toBe(true)
        expect(h.toolHandlers.has('fetch')).toBe(true)
    })

    it('search returns {results:[{id,title,url}]}, not prose', async () => {
        h.search.mockResolvedValue([
            { id: 'mem-1', content: 'Launch slipped to November 12th', type: 'fact', importance: 7, similarity: 0.9, category: null },
        ])
        await buildRouter([selfBrain])

        const parsed = parse(await handlerFor('search')({ query: 'launch' }))
        const results = parsed.results as Array<Record<string, unknown>>

        expect(results).toHaveLength(1)
        expect(results[0].id).toBe('mem-1')
        expect(results[0].title).toBe('Launch slipped to November 12th')
        expect(results[0]).toHaveProperty('url')
    })

    // An empty prose string would be parsed by ChatGPT as a malformed response
    // rather than as "no hits", so the empty case has to stay JSON too.
    it('search returns empty JSON results rather than a prose miss message', async () => {
        h.search.mockResolvedValue([])
        await buildRouter([selfBrain])

        expect(parse(await handlerFor('search')({ query: 'nothing' })).results).toEqual([])
    })

    it('search returns empty JSON results when the key reaches no brains at all', async () => {
        await buildRouter([])

        expect(parse(await handlerFor('search')({ query: 'x' })).results).toEqual([])
    })

    it('memory_search still returns prose for every other client', async () => {
        h.search.mockResolvedValue([
            { id: 'mem-1', content: 'Launch slipped', type: 'fact', importance: 7, similarity: 0.9, category: null },
        ])
        await buildRouter([selfBrain])

        const text = (await handlerFor('memory_search')({ query: 'launch' })).content[0].text
        expect(text).toContain('Federated memory')
        expect(() => JSON.parse(text)).toThrow()
    })
})

describe('router: fetch is scoped to entitled BRAINS, not just projects', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.assertWithinMeterLimit.mockResolvedValue(undefined)
        h.trackUsage.mockReturnValue(undefined)
    })

    it('returns a memory tagged with an entitled brain', async () => {
        h.getOne.mockResolvedValue({
            id: 'mem-1', content: 'Refund policy is 30 days', brainId: 'brain-bought',
            type: 'fact', category: 'policy', importance: 6,
        })
        await buildRouter([boughtBrain])

        const parsed = parse(await handlerFor('fetch')({ id: 'mem-1' }))
        expect(parsed.id).toBe('mem-1')
        expect(parsed.text).toBe('Refund policy is 30 days')
        expect((parsed.metadata as Record<string, unknown>).brain).toBe('acme-support')
    })

    // THE boundary. Same seller project, therefore visible to `getOne`, but a
    // brain this key never bought. Project scope alone would leak it.
    it('refuses a memory belonging to a DIFFERENT brain in the same seller project', async () => {
        h.getOne.mockResolvedValue({
            id: 'mem-secret', content: 'Unreleased pricing', brainId: 'brain-never-bought',
            type: 'fact', category: null, importance: 9,
        })
        await buildRouter([boughtBrain])

        const parsed = parse(await handlerFor('fetch')({ id: 'mem-secret' }))
        expect(parsed.text).toBe('')
        expect((parsed.metadata as Record<string, unknown>).error).toBe('not_found')
        expect(JSON.stringify(parsed)).not.toContain('Unreleased pricing')
    })

    // Untagged rows in a SELLER's project are workspace memory, not brain
    // content — the buyer bought a brain, not the seller's notebook.
    it('refuses an UNTAGGED memory in a seller project', async () => {
        h.getOne.mockResolvedValue({
            id: 'mem-loose', content: 'Internal salary notes', brainId: null,
            type: 'fact', category: null, importance: 5,
        })
        await buildRouter([boughtBrain])

        expect((parse(await handlerFor('fetch')({ id: 'mem-loose' })).metadata as Record<string, unknown>).error).toBe('not_found')
    })

    // ...but in the buyer's OWN store an untagged row is legitimately theirs.
    it('allows an untagged memory from the buyer’s own memory', async () => {
        h.getOne.mockResolvedValue({
            id: 'mem-mine', content: 'I prefer pnpm', brainId: null,
            type: 'preference', category: null, importance: 5,
        })
        await buildRouter([selfBrain])

        expect(parse(await handlerFor('fetch')({ id: 'mem-mine' })).text).toBe('I prefer pnpm')
    })

    it('reports an unknown id the same way as a forbidden one', async () => {
        h.getOne.mockRejectedValue(new Error('ENTITY_NOT_FOUND'))
        await buildRouter([boughtBrain])

        const parsed = parse(await handlerFor('fetch')({ id: 'mem-nope' }))
        expect((parsed.metadata as Record<string, unknown>).error).toBe('not_found')
        expect(parsed.text).toBe('')
    })
})

describe('router: memory_observe writes to the caller’s own memory', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.assertWithinMeterLimit.mockResolvedValue(undefined)
        h.trackUsage.mockReturnValue(undefined)
        h.observeThroughEngine.mockResolvedValue({ saved: [{ content: 'Prefers pnpm' }] })
    })

    it('registers a write tool — without it no web client could ever save', async () => {
        await buildRouter([selfBrain])
        expect(h.toolHandlers.has('memory_observe')).toBe(true)
        expect(h.toolHandlers.has('memory_remember')).toBe(true)
    })

    // Reads federate across every entitled brain; a write must NOT — the memory
    // belongs to the person who said it, not to a brain they bought.
    it('writes to the buyer’s project, never a seller’s', async () => {
        await buildRouter([selfBrain, boughtBrain])
        await handlerFor('memory_observe')({ text: 'I prefer pnpm over npm' })

        expect(h.observeThroughEngine).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ projectId: 'buyer-proj', platformId: 'buyer-plat' }),
        )
    })

    it('meters the write against the caller', async () => {
        await buildRouter([selfBrain])
        await handlerFor('memory_observe')({ text: 'something worth keeping' })

        expect(h.assertWithinMeterLimit).toHaveBeenCalled()
    })

    // memory_observe is fired automatically after a turn — an engine blip must
    // not surface as a tool error and derail the conversation.
    it('soft-fails when the engine is down instead of throwing', async () => {
        h.observeThroughEngine.mockRejectedValue(new Error('engine unreachable'))
        await buildRouter([selfBrain])

        const result = await handlerFor('memory_observe')({ text: 'x' })
        expect(result.content[0].text).toContain('Could not save')
    })

    it('does not meter or call the engine for empty text', async () => {
        await buildRouter([selfBrain])
        await handlerFor('memory_observe')({ text: '   ' })

        expect(h.observeThroughEngine).not.toHaveBeenCalled()
        expect(h.assertWithinMeterLimit).not.toHaveBeenCalled()
    })
})
