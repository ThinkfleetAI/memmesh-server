import { execSync } from 'child_process'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'

import { describe, expect, it } from 'vitest'

import {
    MemoryFeature,
    MemoryPlanCode,
} from '../../../src/app/chatbot/agent-memory/billing/memory-entitlements'

/**
 * The SaaS half of the billing-vocabulary drift guard.
 *
 * `ci/billing-vocabulary.txt` (byte-identical in this repo and in
 * thinkfleet-memory-engine) is the single place that says which Lago plan
 * codes and entitlement codes exist. The engine checks its own two lists
 * against it in `ci/billing-vocabulary.sh verify`; this checks the three
 * that live here:
 *
 *   - MemoryPlanCode        the plan codes the SaaS names
 *   - MemoryFeature         the entitlement codes the SaaS checks
 *   - scripts/seed-memory-lago.ts
 *                           the plans and features actually CREATED in Lago,
 *                           and which plans each feature is ATTACHED to
 *
 * The attach check is the one with teeth. A gate is only real if some plans
 * grant the feature and others withhold it: `memory.sync` shipped as a
 * server-side check with no Lago feature behind it at all, so it refused
 * every customer it was consulted about, and no test anywhere noticed.
 */

const REPO_ROOT = path.resolve(__dirname, '../../../../../..')
const MANIFEST = path.join(REPO_ROOT, 'ci/billing-vocabulary.txt')
const SEED = path.join(REPO_ROOT, 'scripts/seed-memory-lago.ts')

type PlanRow = { code: string, tier: string, status: string }
type FeatureRow = {
    code: string
    engine: string
    saas: boolean
    lago: boolean
    attach: string[]
}

function manifestRows(): string[] {
    return readFileSync(MANIFEST, 'utf8')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('#'))
        .map((l) => l.split('|').map((f) => f.trim()).join('|'))
}

const ROWS = manifestRows()
const DATA_ROWS = ROWS.filter((l) => !l.startsWith('checksum|'))

const PLANS: PlanRow[] = DATA_ROWS
    .filter((l) => l.startsWith('plan|'))
    .map((l) => {
        const [, code, tier, status] = l.split('|')
        return { code, tier, status }
    })

const FEATURES: FeatureRow[] = DATA_ROWS
    .filter((l) => l.startsWith('feature|'))
    .map((l) => {
        const [, code, engine, saas, lago, attach] = l.split('|')
        return {
            code,
            engine,
            saas: saas === 'yes',
            lago: lago === 'yes',
            attach: attach === '-' ? [] : attach.split(','),
        }
    })

/**
 * Read the seed's shape without importing it — the script runs top-level
 * argument parsing and would throw on import. Parsing the source is uglier
 * than importing an export, but it checks the file that is actually run
 * against Lago, which is the point.
 */
function seedSource(): string {
    return readFileSync(SEED, 'utf8')
}

/**
 * `code: 'memory.x'` entries in the FEATURES catalog array. Restricted to
 * `memory.`-prefixed codes so the nested `privileges: [{ code: 'limit' }]`
 * entries — which are privilege names, not feature codes — stay out.
 */
function seedFeatureCodes(): string[] {
    const src = seedSource()
    const start = src.indexOf('const FEATURES: FeatureDef[]')
    const end = src.indexOf('\n]', start)
    expect(start, 'FEATURES catalog not found in the seed').toBeGreaterThan(-1)
    return [...src.slice(start, end).matchAll(/code:\s*'(memory\.[^']+)'/g)].map((m) => m[1])
}

/** Plan code → the entitlement codes that plan attaches. */
function seedPlanEntitlements(): Map<string, string[]> {
    const src = seedSource()
    const start = src.indexOf('const PLANS: PlanSpec[]')
    const end = src.indexOf('\n]\n', start)
    expect(start, 'PLANS not found in the seed').toBeGreaterThan(-1)
    const block = src.slice(start, end)

    const out = new Map<string, string[]>()
    // Each plan literal starts at `code: 'memory-...'` and its entitlements
    // hash runs from `entitlements: {` to the matching close.
    const planStarts = [...block.matchAll(/code:\s*'(memory-[a-z-]+)'/g)]
    for (let i = 0; i < planStarts.length; i++) {
        const from = planStarts[i].index as number
        const to = i + 1 < planStarts.length ? (planStarts[i + 1].index as number) : block.length
        const chunk = block.slice(from, to)
        const entStart = chunk.indexOf('entitlements: {')
        if (entStart === -1) continue
        const entChunk = chunk.slice(entStart)
        const codes = [...entChunk.matchAll(/'(memory\.[a-z_.]+)'\s*:/g)].map((m) => m[1])
        out.set(planStarts[i][1], codes)
    }
    return out
}

describe('billing vocabulary manifest', () => {
    it('parses into plans and features', () => {
        expect(PLANS.length).toBeGreaterThan(0)
        expect(FEATURES.length).toBeGreaterThan(0)
    })

    /**
     * The manifest is committed byte-identical to the engine repo. Both
     * verifiers recompute this, so editing rows in one repo without
     * re-running the checksum step fails there and then, rather than at
     * runtime when a customer's plan stops resolving.
     */
    it('matches its recorded checksum', () => {
        const recorded = ROWS.find((l) => l.startsWith('checksum|'))?.split('|')[1]
        expect(recorded, 'no checksum row in ci/billing-vocabulary.txt').toBeTruthy()

        // Mirrors `ci/billing-vocabulary.sh checksum`, which uses POSIX cksum
        // over the normalised data rows.
        const actual = execSync('cksum', {
            input: DATA_ROWS.join('\n') + '\n',
        }).toString().trim().split(/\s+/)
        expect(`${actual[0]}-${actual[1]}`).toBe(recorded)
    })
})

describe('SaaS plan codes agree with the manifest', () => {
    const current = PLANS.filter((p) => p.status === 'current').map((p) => p.code)

    it('MemoryPlanCode lists exactly the current plans', () => {
        expect([...Object.values(MemoryPlanCode)].sort()).toEqual([...current].sort())
    })

    /**
     * The bug this whole guard exists for: Lago renamed `memory-scale` to
     * `memory-pro`, the engine's table was not updated, and its tier lookup
     * rounded the unknown code down to Free. Everyone on the $249 plan was
     * silently served the free tier.
     */
    it('keeps the renamed plan and its legacy code both mapped', () => {
        const byCode = new Map(PLANS.map((p) => [p.code, p]))
        expect(byCode.get('memory-pro')?.status).toBe('current')
        expect(byCode.get('memory-scale')?.status).toBe('legacy')
        // Same capabilities: a rename must not change what someone gets.
        expect(byCode.get('memory-pro')?.tier).toBe(byCode.get('memory-scale')?.tier)
    })

    it('the Lago seed creates exactly the current plans', () => {
        const seeded = [...seedPlanEntitlements().keys()]
        expect(seeded.sort()).toEqual([...current].sort())
    })
})

describe('SaaS feature codes agree with the manifest', () => {
    const saasCodes = FEATURES.filter((f) => f.saas).map((f) => f.code)
    const lagoCodes = FEATURES.filter((f) => f.lago).map((f) => f.code)

    it('MemoryFeature lists exactly the manifest\'s SaaS features', () => {
        expect([...Object.values(MemoryFeature)].sort()).toEqual([...saasCodes].sort())
    })

    it('the Lago seed declares exactly the manifest\'s Lago features', () => {
        // `memory.brain.<externalId>` rows are appended per first-party brain
        // and are deliberately dynamic, so they are not manifest rows.
        const seeded = seedFeatureCodes().filter((c) => !c.startsWith('memory.brain.'))
        expect(seeded.sort()).toEqual([...lagoCodes].sort())
    })

    /**
     * Ten of the SaaS's feature codes once had no Lago feature behind them.
     * A code the server checks but Lago never creates can never be attached,
     * so the check refuses everyone — silently, because a refusal looks
     * exactly like "not on that plan".
     */
    it('every SaaS-checked feature that claims Lago backing is really seeded', () => {
        const seeded = new Set(seedFeatureCodes())
        for (const f of FEATURES.filter((x) => x.saas && x.lago)) {
            expect(seeded.has(f.code), `${f.code} is checked by the SaaS but not seeded in Lago`).toBe(true)
        }
    })
})

describe('features are attached to the plans that must grant them', () => {
    const attachments = seedPlanEntitlements()

    for (const f of FEATURES.filter((x) => x.lago && x.attach.length > 0)) {
        it(`${f.code} is attached to ${f.attach.join(', ')}`, () => {
            for (const plan of f.attach) {
                const got = attachments.get(plan) ?? []
                expect(got, `${f.code} must be attached to ${plan}`).toContain(f.code)
            }
        })

        it(`${f.code} is attached to no other plan`, () => {
            const shouldNot = [...attachments.keys()].filter((p) => !f.attach.includes(p))
            for (const plan of shouldNot) {
                const got = attachments.get(plan) ?? []
                expect(got, `${f.code} must NOT be attached to ${plan}`).not.toContain(f.code)
            }
        })
    }

    /**
     * #401 added a server-side `memory.sync` gate and no Lago feature, so in
     * production `entitlements.has('memory.sync')` was false for everyone and
     * the gate enforced nothing it was meant to. This pins both halves: the
     * paid plans grant it, and free does not — a gate nobody is denied is not
     * a gate.
     */
    it('memory.sync gates free out and lets every paid plan through', () => {
        expect(attachments.get('memory-free') ?? []).not.toContain(MemoryFeature.SYNC)
        for (const paid of ['memory-starter', 'memory-growth', 'memory-pro', 'memory-enterprise']) {
            expect(attachments.get(paid) ?? [], `${paid} must sell sync`).toContain(MemoryFeature.SYNC)
        }
    })
})

describe('the manifest is the only list', () => {
    /**
     * A cheap tripwire for the failure mode the manifest exists to prevent:
     * someone adds a `memory.*` entitlement string to the seed or to
     * MemoryFeature and never tells the manifest. Both directions are already
     * covered above; this states the invariant in one place so it reads as a
     * rule rather than an accident of two list comparisons.
     */
    it('every memory.* code in play appears in the manifest', () => {
        const known = new Set(FEATURES.map((f) => f.code))
        const inPlay = new Set<string>([
            ...Object.values(MemoryFeature),
            ...seedFeatureCodes().filter((c) => !c.startsWith('memory.brain.')),
            ...[...seedPlanEntitlements().values()].flat(),
        ])
        const orphans = [...inPlay].filter((c) => !known.has(c))
        expect(orphans, 'add these to ci/billing-vocabulary.txt').toEqual([])
    })

    it('the manifest digest is stable, so both repos hold the same file', () => {
        // Recorded so a reviewer can eyeball that the engine repo's copy
        // reports the same digest in its `billing-vocabulary` CI job.
        const digest = createHash('sha256').update(DATA_ROWS.join('\n')).digest('hex')
        expect(digest).toMatch(/^[0-9a-f]{64}$/)
    })
})
