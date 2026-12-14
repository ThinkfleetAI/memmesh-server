/* eslint-disable no-console */
/**
 * Smoke test against live Lago. Exercises:
 *  - plans.list / plans.findByCode
 *  - entitlements.listForPlan
 *  - customers.upsert (idempotent)
 *  - subscriptions.create  (assigns aistack-starter)
 *  - entitlements.forSubscription
 *  - wallets.create + topUp
 *  - events.report
 *  - cleanup: terminate sub, delete wallet, delete customer
 *
 * Run with:
 *   LAGO_API_KEY=... LAGO_BASE_URL=https://billing-api.thinkfleet.ai \
 *     bun run packages/server/billing-client/src/smoke-test.ts
 */
import { createBillingClient } from './lib/billing-client'

const apiKey = process.env['LAGO_API_KEY']
const baseUrl = process.env['LAGO_BASE_URL'] ?? 'https://billing-api.thinkfleet.ai'
if (!apiKey) {
    console.error('LAGO_API_KEY env required')
    process.exit(1)
}

const TEST_EXTERNAL_ID = `smoke-test-${Date.now()}`

async function main() {
    const client = createBillingClient({ baseUrl, apiKey: apiKey! })
    console.log(`Smoke-testing against ${baseUrl}`)
    console.log(`Test customer external_id: ${TEST_EXTERNAL_ID}\n`)

    // 1. Read plans
    const plans = await client.plans.list()
    console.log(`✓ plans.list → ${plans.length} plans`)
    const starter = await client.plans.findByCode('aistack-starter')
    if (!starter) throw new Error('aistack-starter plan not found in Lago')
    console.log(`✓ plans.findByCode('aistack-starter') → ${starter.name} `
        + `($${starter.amount_cents / 100}/${starter.interval})`)

    // 2. Read plan entitlements
    const starterEnts = await client.entitlements.listForPlan('aistack-starter')
    console.log(`✓ entitlements.listForPlan → ${starterEnts.length} entitlements`)
    const set = client.entitlements.buildSet(starterEnts)
    console.log(`  has aistack.agents       → ${set.has('aistack.agents')}`)
    console.log(`  has aistack.sso          → ${set.has('aistack.sso')}`)
    console.log(`  active_flows limit       → ${set.privilege('aistack.active_flows', 'limit')}`)
    console.log(`  ai_credits included      → ${set.privilege('aistack.ai_credits', 'included_monthly')}`)

    // 3. Upsert customer (idempotent)
    const customer = await client.customers.upsert({
        external_id: TEST_EXTERNAL_ID,
        name: 'Smoke Test Customer',
        email: 'smoke-test@thinkfleet.ai',
        currency: 'USD',
    })
    console.log(`✓ customers.upsert → ${customer.lago_id}`)

    // Re-upsert returns same customer (idempotency check)
    const customer2 = await client.customers.upsert({
        external_id: TEST_EXTERNAL_ID,
        name: 'Smoke Test Customer',
    })
    if (customer2.lago_id !== customer.lago_id) {
        throw new Error('Upsert returned a different customer the second time')
    }
    console.log(`✓ customers.upsert (re-call) → same lago_id`)

    // 4. Create subscription
    const subExternalId = `${TEST_EXTERNAL_ID}-sub`
    const sub = await client.subscriptions.create({
        external_customer_id: TEST_EXTERNAL_ID,
        external_id: subExternalId,
        plan_code: 'aistack-starter',
    })
    console.log(`✓ subscriptions.create → ${sub.lago_id} (status=${sub.status})`)

    // 5. Read subscription entitlements
    const subEnts = await client.entitlements.forSubscription(subExternalId)
    console.log(`✓ entitlements.forSubscription → ${subEnts.raw.length} entitlements `
        + `(has aistack.agents=${subEnts.has('aistack.agents')})`)

    // 6. Create wallet
    const wallet = await client.wallets.create({
        external_customer_id: TEST_EXTERNAL_ID,
        rate_amount: '0.0015',
        currency: 'USD',
        name: 'AI Credits',
        granted_credits: '100',
    })
    console.log(`✓ wallets.create → ${wallet.lago_id} (balance=${wallet.credits_balance})`)

    // 7. Top up wallet
    await client.wallets.topUp({
        wallet_id: wallet.lago_id,
        paid_credits: '500',
        metadata: [{ key: 'smoke_test', value: 'true' }],
    })
    console.log(`✓ wallets.topUp → +500 paid credits`)

    // 8. Fire a usage event
    const txId = `smoke-${Date.now()}`
    await client.events.report({
        transaction_id: txId,
        external_subscription_id: subExternalId,
        code: 'ai_credit_used',
        properties: { credits: 50 },
    })
    console.log(`✓ events.report → ai_credit_used credits=50 tx_id=${txId}`)

    // 9. Cleanup
    console.log('\nCleaning up...')
    await client.subscriptions.terminate(subExternalId)
    console.log(`  ✓ subscription terminated`)
    await client.wallets.terminate(wallet.lago_id)
    console.log(`  ✓ wallet terminated`)
    await client.customers.deleteByExternalId(TEST_EXTERNAL_ID)
    console.log(`  ✓ customer deleted`)

    console.log('\nAll smoke tests passed. ✅')
}

main().catch((err) => {
    console.error('\n✗ Smoke test failed:', err.message)
    if (err.details) console.error('  details:', JSON.stringify(err.details))
    process.exit(1)
})
