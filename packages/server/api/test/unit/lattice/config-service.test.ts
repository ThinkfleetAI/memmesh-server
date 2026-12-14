import { ContactEventType } from '@activepieces/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Lattice — config service unit tests.
 *
 * Verifies the env-var override path works (operators with custom
 * event taxonomies can swap the extractor's input streams without
 * touching code) and that bad input falls back to defaults rather
 * than silently pulling zero events.
 *
 * The service reads from `system.get(AppSystemProp.X)` which under
 * the hood reads `process.env.AP_X`. We mutate process.env directly
 * and reload the module so each test gets a fresh config snapshot.
 */

type ConfigModule = typeof import('../../../src/app/lattice/lattice-config-service')

async function loadModule(): Promise<ConfigModule> {
    vi.resetModules()
    return import('../../../src/app/lattice/lattice-config-service')
}

const ENV_KEYS = [
    'AP_LATTICE_PURCHASE_EVENT_TYPES',
    'AP_LATTICE_ENGAGEMENT_EVENT_TYPES',
    'AP_LATTICE_SENT_EVENT_TYPES',
] as const

describe('latticeConfigService.getEventTypes', () => {
    let saved: Record<string, string | undefined> = {}

    beforeEach(() => {
        saved = {}
        for (const k of ENV_KEYS) {
            saved[k] = process.env[k]
            delete process.env[k]
        }
    })

    afterEach(() => {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k]
            else process.env[k] = saved[k]
        }
        vi.resetModules()
    })

    it('returns hardcoded defaults when no env override is set', async () => {
        const { latticeConfigService } = await loadModule()
        const cfg = latticeConfigService.getEventTypes('proj_x')
        expect(cfg.purchaseEventTypes).toEqual([ContactEventType.PURCHASE])
        expect(cfg.engagementEventTypes).toEqual([
            ContactEventType.CAMPAIGN_REDEEMED,
            ContactEventType.INTERACTION,
        ])
        expect(cfg.sentEventTypes).toEqual([ContactEventType.CAMPAIGN_SENT])
    })

    it('honors the purchase override and ignores unrecognised values', async () => {
        // Two valid + one unknown: the unknown should be filtered.
        process.env.AP_LATTICE_PURCHASE_EVENT_TYPES = 'purchase, custom, garbage_event_type_that_does_not_exist'
        const { latticeConfigService } = await loadModule()
        const cfg = latticeConfigService.getEventTypes('proj_x')
        expect(cfg.purchaseEventTypes).toEqual([
            ContactEventType.PURCHASE,
            ContactEventType.CUSTOM,
        ])
    })

    it('falls back to defaults when override parses to an empty list', async () => {
        // All values unrecognised → fallback rather than silently pulling
        // zero events (which would be the worst failure mode — quiet no-op).
        process.env.AP_LATTICE_PURCHASE_EVENT_TYPES = 'totally_unknown,also_garbage'
        const { latticeConfigService } = await loadModule()
        const cfg = latticeConfigService.getEventTypes('proj_x')
        expect(cfg.purchaseEventTypes).toEqual([ContactEventType.PURCHASE])
    })

    it('falls back to defaults on whitespace-only override', async () => {
        process.env.AP_LATTICE_ENGAGEMENT_EVENT_TYPES = '   '
        const { latticeConfigService } = await loadModule()
        const cfg = latticeConfigService.getEventTypes('proj_x')
        expect(cfg.engagementEventTypes).toEqual([
            ContactEventType.CAMPAIGN_REDEEMED,
            ContactEventType.INTERACTION,
        ])
    })

    it('overrides the engagement + sent tracks independently', async () => {
        process.env.AP_LATTICE_ENGAGEMENT_EVENT_TYPES = 'feedback'
        process.env.AP_LATTICE_SENT_EVENT_TYPES = 'campaign_sent,custom'
        const { latticeConfigService } = await loadModule()
        const cfg = latticeConfigService.getEventTypes('proj_x')
        expect(cfg.engagementEventTypes).toEqual([ContactEventType.FEEDBACK])
        expect(cfg.sentEventTypes).toEqual([
            ContactEventType.CAMPAIGN_SENT,
            ContactEventType.CUSTOM,
        ])
        // Purchase track unchanged.
        expect(cfg.purchaseEventTypes).toEqual([ContactEventType.PURCHASE])
    })
})
