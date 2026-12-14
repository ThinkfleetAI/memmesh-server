/* eslint-disable no-console */
/**
 * Live verification: cross-product entitlement union for Ryan's account.
 *
 *   rrader26@gmail.com has TWO active subscriptions:
 *     - aistack-enterprise (29 entitlements with aistack.* prefix)
 *     - internal-app         (~7 entitlements with growth.* prefix)
 *
 * The entitlement checker should see ALL of them when querying by email,
 * proving cross-product unification works end-to-end.
 *
 * Run with:
 *   LAGO_API_KEY=... LAGO_BASE_URL=https://billing-api.thinkfleet.ai \
 *     bun run packages/server/billing-client/src/cross-product-verify.ts
 */
import { createBillingClient } from './lib/billing-client'

const apiKey = process.env['LAGO_API_KEY']
const baseUrl = process.env['LAGO_BASE_URL'] ?? 'https://billing-api.thinkfleet.ai'
if (!apiKey) {
    console.error('LAGO_API_KEY env required')
    process.exit(1)
}

async function main() {
    const client = createBillingClient({ baseUrl, apiKey: apiKey! })
    const email = 'rrader26@gmail.com'

    console.log(`\n=== Verifying cross-product unification for ${email} ===\n`)

    // 1. List all of this email's active subs
    const subs = await client.subscriptions.listByCustomer(email)
    const active = subs.filter((s) => s.status === 'active')
    console.log(`Active subscriptions: ${active.length}`)
    for (const sub of active) {
        console.log(`  - ${sub.external_id}  plan=${sub.plan_code}  status=${sub.status}`)
    }

    if (active.length < 2) {
        console.warn('\n⚠️  Expected at least 2 active subs for cross-product test. Bailing.')
        process.exit(1)
    }

    // 2. Fetch entitlements per sub
    console.log('\nEntitlements per subscription:')
    const allCodes = new Set<string>()
    for (const sub of active) {
        const ents = await client.entitlements.listForSubscription(sub.external_id)
        const codes = ents.map((e) => e.code).sort()
        console.log(`  - ${sub.external_id} (${codes.length} ents)`)
        codes.forEach((c) => allCodes.add(c))
    }

    // 3. Verify union has both aistack.* and growth.* features (proof of cross-product)
    const aistackEnts = [...allCodes].filter((c) => c.startsWith('aistack.'))
    const growthEnts = [...allCodes].filter((c) => c.startsWith('growth.'))
    console.log(`\n=== UNION ===`)
    console.log(`  Total unique entitlements: ${allCodes.size}`)
    console.log(`  aistack.*: ${aistackEnts.length}`)
    console.log(`  growth.*:  ${growthEnts.length}`)

    const expectedAistack = ['aistack.chatbots', 'aistack.mcps', 'aistack.analytics']
    const expectedGrowth = ['growth.ai_receptionist', 'growth.reputation_autopilot', 'growth.commerce']

    console.log('\nSpot checks (should all be TRUE):')
    for (const c of [...expectedAistack, ...expectedGrowth]) {
        const ok = allCodes.has(c)
        console.log(`  [${ok ? '✓' : '✗'}] has '${c}': ${ok}`)
    }

    const allOk = [...expectedAistack, ...expectedGrowth].every((c) => allCodes.has(c))
    if (allOk) {
        console.log('\n✅ Cross-product unification verified — Ryan has both AI Stack + GrowthOS features visible from a single email-keyed account.')
    }
    else {
        console.log('\n✗ Some expected entitlements are missing.')
        process.exit(1)
    }
}

main().catch((err) => {
    console.error('\n✗ Verification failed:', err.message)
    if (err.details) console.error('  details:', JSON.stringify(err.details))
    process.exit(1)
})
