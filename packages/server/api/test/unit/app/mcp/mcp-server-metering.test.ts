import { PlatformUsageMetric } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Hosted Mesh Router gate + metering (mcp-service.buildServer).
 *
 * Pins the two behaviours that make the hosted MCP surface billable:
 *   1. buildServer refuses (throws) when the platform lacks the MESH_ROUTER
 *      entitlement — the access gate.
 *   2. every tools/call meters exactly one mesh_router_call; memory_predict
 *      additionally meters one prediction (so predictions never leak unmetered
 *      through the hosted surface).
 *
 * Everything the buildServer touches (quota service, project lookup, agent
 * memory service, engine client, the MCP SDK, the repo factory) is mocked so
 * this is a pure unit test — no DB, no network, no real MCP transport. The MCP
 * SDK mock captures each registered tool handler so we can invoke it directly.
 */

const h = vi.hoisted(() => ({
    assertEntitled: vi.fn(),
    assertWithinMeterLimit: vi.fn(),
    trackUsage: vi.fn(),
    chargeInference: vi.fn(),
    create: vi.fn(),
    search: vi.fn(),
    del: vi.fn(),
    update: vi.fn(),
    predict: vi.fn(),
    buildContext: vi.fn(),
    getHealthProfile: vi.fn(),
    getCohortHealthRisk: vi.fn(),
    recordCall: vi.fn(),
    // name -> registered tool handler, populated by the McpServer mock below.
    toolHandlers: new Map<string, (args: unknown) => Promise<unknown>>(),
}))

// The seller-revenue ledger (MR-14). Separate from Lago metering: Lago bills
// the buyer, this credits the seller.
vi.mock('../../../../src/app/marketplace/brain-usage.service', () => ({
    brainUsageService: (): Record<string, unknown> => ({ recordCall: h.recordCall }),
}))

vi.mock('../../../../src/app/chatbot/agent-memory/billing/memory-quota.service', () => ({
    memoryQuotaService: (): Record<string, unknown> => ({
        assertEntitled: h.assertEntitled,
        assertWithinMeterLimit: h.assertWithinMeterLimit,
        trackUsage: h.trackUsage,
        chargeInference: h.chargeInference,
    }),
}))

// Avoid DB / entity wiring at import time (mcpServerRepository = repoFactory(...)).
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
        create: h.create, search: h.search, delete: h.del, update: h.update,
    }),
}))
vi.mock('../../../../src/app/memory-client', () => ({
    memoryClient: {
        predict: h.predict,
        buildContext: h.buildContext,
        getHealthProfile: h.getHealthProfile,
        getCohortHealthRisk: h.getCohortHealthRisk,
    },
}))

// Fake MCP server: capture each registered tool handler (5th arg) by name.
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
    McpServer: class {
        tool(
            name: string,
            _desc: string,
            _schema: unknown,
            _annotations: unknown,
            handler: (args: unknown) => Promise<unknown>,
        ): void {
            h.toolHandlers.set(name, handler)
        }
        async connect(): Promise<void> {}
        async close(): Promise<void> {}
    },
}))

import { InferenceOp } from '@activepieces/shared'
import { MemoryFeature, MemoryMeter } from '../../../../src/app/chatbot/agent-memory/billing/memory-entitlements'
import { mcpServerService } from '../../../../src/app/mcp/mcp-service'

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never
const mcp = { id: 'm1', projectId: 'proj-1', token: 'tok', status: 'ENABLED', externalServers: [] } as never

async function build(): Promise<void> {
    await mcpServerService(log).buildServer({ mcp })
}

function handlerFor(name: string): (args: unknown) => Promise<unknown> {
    const fn = h.toolHandlers.get(name)
    if (fn === undefined) {
        throw new Error(`tool ${name} was not registered`)
    }
    return fn
}

function meterCodes(): unknown[] {
    return h.trackUsage.mock.calls.map((c) => (c[0] as { meter: string }).meter)
}

describe('hosted Mesh Router gate + metering', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.toolHandlers.clear()
        h.assertEntitled.mockResolvedValue(undefined)
        h.assertWithinMeterLimit.mockResolvedValue(undefined)
        h.trackUsage.mockReturnValue(undefined)
        h.create.mockResolvedValue({ id: 'mem-1', content: 'hi' })
        h.search.mockResolvedValue([])
        h.predict.mockResolvedValue({ predictions: [] })
    })

    // The hosted Router is METERED, not GATED. The old boolean gate protected
    // nothing — a free user's COGS is already bounded by subjects / events /
    // predictions on the WRITE path, and they could burn the same resources over
    // local stdio for free. It only taxed the activation moment. We monetise the
    // road (per-call bundle), not the door.
    it('does NOT gate the hosted server on a MESH_ROUTER entitlement', async () => {
        h.assertEntitled.mockRejectedValue(new Error('FEATURE_DISABLED'))

        await expect(mcpServerService(log).buildServer({ mcp })).resolves.not.toThrow()
        expect(h.assertEntitled).not.toHaveBeenCalledWith(expect.anything(), MemoryFeature.MESH_ROUTER)
    })

    it('still meters every hosted call against the per-tier Router bundle', async () => {
        await mcpServerService(log).buildServer({ mcp })
        await handlerFor('memory_search')({ query: 'x' })

        expect(h.assertWithinMeterLimit).toHaveBeenCalledWith(
            expect.objectContaining({ feature: MemoryFeature.MESH_ROUTER }),
        )
    })

    it('registers the canonical Brain Interface v1 tools plus legacy aliases', async () => {
        await build()
        for (const name of ['memory_observe', 'memory_search', 'memory_recall', 'memory_predict', 'memory_build_context']) {
            expect(h.toolHandlers.has(name)).toBe(true)
        }
        // legacy aliases retained
        expect(h.toolHandlers.has('memory_remember')).toBe(true)
    })

    it('meters exactly one mesh_router_call per tools/call (memory_observe)', async () => {
        await build()
        const observe = handlerFor('memory_observe')
        await observe({ content: 'hello' })

        expect(h.assertWithinMeterLimit).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-1',
            feature: MemoryFeature.MESH_ROUTER,
            meter: MemoryMeter.MESH_ROUTER_CALLS,
            metric: PlatformUsageMetric.MEMORY_MESH_ROUTER_CALLS,
        }))
        expect(h.trackUsage).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-1',
            meter: MemoryMeter.MESH_ROUTER_CALLS,
            properties: { project_id: 'proj-1' },
        }))
        expect(meterCodes().filter((m) => m === MemoryMeter.MESH_ROUTER_CALLS)).toHaveLength(1)
        expect(h.create).toHaveBeenCalledTimes(1)
    })

    it('additionally meters a prediction on memory_predict (no unmetered leak)', async () => {
        await build()
        const predict = handlerFor('memory_predict')
        await predict({ subjectKind: 'user', subjectExternalId: 'u1' })

        expect(h.predict).toHaveBeenCalledTimes(1)
        expect(meterCodes()).toContain(MemoryMeter.MESH_ROUTER_CALLS)
        expect(meterCodes()).toContain(MemoryMeter.PREDICTIONS)
    })
})

describe('brain consumption server gate + metering (MR-12)', () => {
    const BRAIN = {
        callerProjectId: 'proj-caller',
        callerPlatformId: 'plat-caller',
        brainId: 'brain-1',
        brainExternalId: 'sec-edgar-financials',
        sellerProjectId: 'proj-owner',
        // Free by default; the paid-vs-free metering rules are asserted explicitly.
        brainIsPaid: false,
        tenant: { platformId: 'plat-owner', projectId: 'proj-owner' },
    }

    async function buildBrain(): Promise<void> {
        await mcpServerService(log).buildBrainServer(BRAIN)
    }

    beforeEach(() => {
        vi.clearAllMocks()
        h.toolHandlers.clear()
        h.assertEntitled.mockResolvedValue(undefined)
        h.assertWithinMeterLimit.mockResolvedValue(undefined)
        h.trackUsage.mockReturnValue(undefined)
        h.search.mockResolvedValue([])
        h.predict.mockResolvedValue({ predictions: [] })
        h.recordCall.mockResolvedValue(undefined)
        h.chargeInference.mockResolvedValue(5)   // units burned by the op
    })

    /**
     * Three-party accounting on ONE call, and the whole point of the marketplace
     * economics:
     *
     *   buyer  → billed brain_calls (their bundle) + owes the seller per-call
     *   seller → credited revenue (our ledger) + billed PREDICTIONS for the
     *            inference their brain just burned, on THEIR MemMesh plan
     *   us     → take rate at settlement
     *
     * Conflating any two of these is how a marketplace leaks money.
     */
    it('charges MODEL SPEND to the SELLER — it is their brain, their COGS', async () => {
        await buildBrain()
        await handlerFor('memory_predict')({ subjectKind: 'user', subjectExternalId: 'u1' })

        // The buyer is billed for the brain_call...
        expect(h.trackUsage).toHaveBeenCalledWith(
            expect.objectContaining({ platformId: 'plat-caller', meter: MemoryMeter.BRAIN_CALLS }),
        )
        // ...and the SELLER is charged for the inference it burned.
        expect(h.chargeInference).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-owner',
            op: InferenceOp.PREDICT,
            properties: expect.objectContaining({ brain_id: 'sec-edgar-financials' }),
        }))
    })

    it('charges the seller LESS for a cheap tool than for an LLM one', async () => {
        await buildBrain()
        await handlerFor('memory_search')({ query: 'revenue' })

        expect(h.chargeInference).toHaveBeenCalledWith(
            expect.objectContaining({ platformId: 'plat-owner', op: InferenceOp.SEARCH }),
        )
    })

    /**
     * A PAID brain must NEVER be capped by the seller's plan — buyers paid for
     * access and their service cannot depend on a stranger's subscription tier.
     * We serve it uncapped (enforce: false) and net the COGS off the payout.
     * A FREE brain has no revenue to net against, so the seller's bundle bounds it.
     */
    it('does NOT cap a PAID brain against the seller\'s inference bundle', async () => {
        await mcpServerService(log).buildBrainServer({ ...BRAIN, brainIsPaid: true })
        await handlerFor('memory_predict')({ subjectKind: 'user', subjectExternalId: 'u1' })

        expect(h.chargeInference).toHaveBeenCalledWith(
            expect.objectContaining({ platformId: 'plat-owner', enforce: false }),
        )
    })

    it('DOES cap a FREE brain against the seller\'s inference bundle', async () => {
        await mcpServerService(log).buildBrainServer({ ...BRAIN, brainIsPaid: false })
        await handlerFor('memory_predict')({ subjectKind: 'user', subjectExternalId: 'u1' })

        expect(h.chargeInference).toHaveBeenCalledWith(
            expect.objectContaining({ platformId: 'plat-owner', enforce: true }),
        )
    })

    // Brain Card §13.2: predict is an OPTIONAL declared tool.
    it('omits memory_predict entirely when the Brain Card disables it', async () => {
        await mcpServerService(log).buildBrainServer({ ...BRAIN, predictEnabled: false })

        expect(h.toolHandlers.has('memory_predict')).toBe(false)
        // The required read-side tools are still there.
        expect(h.toolHandlers.has('memory_search')).toBe(true)
    })

    // MR-14: the same call both bills the buyer (Lago) and credits the seller
    // (our ledger). These are separate systems on purpose — see brain-usage.service.
    it('credits the SELLER on our own ledger, not just the buyer\'s Lago meter', async () => {
        await buildBrain()
        await handlerFor('memory_search')({ query: 'revenue' })

        expect(h.recordCall).toHaveBeenCalledWith({
            brainId: 'brain-1',
            sellerProjectId: 'proj-owner',
            buyerProjectId: 'proj-caller',
            inferenceUnits: 5,      // the model spend this call burned
        })
    })

    it('does NOT credit revenue when a seller calls their own brain', async () => {
        await mcpServerService(log).buildBrainServer({
            ...BRAIN,
            // The caller IS the owner — testing your own brain must not pay you.
            callerProjectId: 'proj-owner',
        })
        await handlerFor('memory_search')({ query: 'revenue' })

        expect(h.recordCall).not.toHaveBeenCalled()
        // ...but it's still metered against their own brain_calls bundle.
        expect(h.assertWithinMeterLimit).toHaveBeenCalled()
    })

    /**
     * Consuming a brain you BOUGHT must not require a MemMesh subscription.
     *
     * `memory.mesh_router` is the SaaS entitlement to run YOUR OWN hosted Router
     * over YOUR OWN memory (buildServer). A marketplace purchase is governed by
     * the buyer's terms with the SELLER — so a Free-tier buyer who has paid a
     * seller in full must be able to use what they bought. Gating this on
     * mesh_router meant we could take someone's money and hand them a 403.
     */
    it('does NOT require MESH_ROUTER to consume a brain (that gates your OWN router)', async () => {
        h.assertEntitled.mockRejectedValue(new Error('FEATURE_DISABLED'))

        // Builds fine even though the caller has no mesh_router entitlement.
        await expect(buildBrain()).resolves.not.toThrow()
        expect(h.assertEntitled).not.toHaveBeenCalledWith('plat-caller', MemoryFeature.MESH_ROUTER)
    })

    // The brain_calls bundle is fair-use on FREE brains only. On a PAID brain the
    // buyer has per-call terms with the seller — throttling them by their own
    // MemMesh plan would block a paid-up customer and cap a deal we take a cut of.
    it('does NOT throttle a PAID brain against the buyer\'s brain_calls bundle', async () => {
        await mcpServerService(log).buildBrainServer({ ...BRAIN, brainIsPaid: true })
        await handlerFor('memory_search')({ query: 'revenue' })

        expect(h.assertWithinMeterLimit).not.toHaveBeenCalledWith(
            expect.objectContaining({ feature: MemoryFeature.BRAIN_CALLS }),
        )
        // ...but the call is still metered, for the invoice and for analytics.
        expect(h.trackUsage).toHaveBeenCalledWith(
            expect.objectContaining({ meter: MemoryMeter.BRAIN_CALLS }),
        )
    })

    it('DOES cap a FREE brain against the buyer\'s brain_calls bundle (fair use)', async () => {
        await mcpServerService(log).buildBrainServer({ ...BRAIN, brainIsPaid: false })
        await handlerFor('memory_search')({ query: 'revenue' })

        expect(h.assertWithinMeterLimit).toHaveBeenCalledWith(
            expect.objectContaining({
                platformId: 'plat-caller',
                feature: MemoryFeature.BRAIN_CALLS,
            }),
        )
    })

    it('exposes only read-only Brain Interface v1 tools (no observe/forget/update)', async () => {
        await buildBrain()
        for (const name of ['memory_search', 'memory_recall', 'memory_predict', 'memory_build_context']) {
            expect(h.toolHandlers.has(name)).toBe(true)
        }
        for (const name of ['memory_observe', 'memory_remember', 'memory_forget', 'memory_update']) {
            expect(h.toolHandlers.has(name)).toBe(false)
        }
    })

    it('meters a brain_call tagged with brain_id, billed to the caller, routed to the backing tenant', async () => {
        await buildBrain()
        const search = handlerFor('memory_search')
        await search({ query: 'revenue' })

        // routed to the brain's backing store, not the caller's
        expect(h.search).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-owner',
            projectId: 'proj-owner',
        }))
        // gated + metered on the caller's brain_calls bundle
        expect(h.assertWithinMeterLimit).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-caller',
            feature: MemoryFeature.BRAIN_CALLS,
            meter: MemoryMeter.BRAIN_CALLS,
            metric: PlatformUsageMetric.MEMORY_BRAIN_CALLS,
        }))
        expect(h.trackUsage).toHaveBeenCalledWith(expect.objectContaining({
            platformId: 'plat-caller',
            meter: MemoryMeter.BRAIN_CALLS,
            properties: { project_id: 'proj-caller', brain_id: 'sec-edgar-financials' },
        }))
        // brain consumption must NOT touch the generic mesh_router_calls meter
        expect(meterCodes()).not.toContain(MemoryMeter.MESH_ROUTER_CALLS)
    })
})
