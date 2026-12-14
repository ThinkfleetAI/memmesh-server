/**
 * Lattice demo seeder — drives the public the platform API to populate a
 * project with five personas whose event histories produce every pattern
 * kind the Lattice extractor knows about, plus one immediately-overdue
 * persona that triggers a pattern_break on the next monitor tick.
 *
 * Runs against any environment (local, QA, prod) — no embedded seed
 * endpoint, no env gate. Idempotent: each persona is keyed by an
 * externalId in the `lattice-demo` namespace, so re-running skips
 * already-seeded contacts. Event seeding bails per-contact when at
 * least one event tagged `source=lattice-demo-seed` is already present.
 *
 * Usage:
 *   bun run scripts/lattice-demo-seed.ts \
 *     --base-url=http://localhost:3000 \
 *     --project-id=yFBR4zBuxC6hskRQrNOVz \
 *     --chatbot-id=<some-chatbot-id> \
 *     --token=<api-token>
 *
 * Or via env vars: LATTICE_DEMO_BASE_URL / LATTICE_DEMO_PROJECT_ID /
 *                  LATTICE_DEMO_CHATBOT_ID / LATTICE_DEMO_TOKEN
 *
 * Cleanup: scripts/lattice-demo-purge.ts removes every contact + event
 * created by this seeder (matched by the same externalId namespace).
 */

type Args = {
    baseUrl: string
    apiPrefix: string
    projectId: string
    chatbotId: string
    token: string
    skipExtract: boolean
    skipMonitor: boolean
}

type Persona = {
    /** Stable key embedded in externalIds[lattice-demo] for dedup. */
    key: string
    name: string
    email: string
    phone: string
    /** Free-text describing what this persona demonstrates. */
    demonstrates: string
    /** Builds the event timeline. occurredAt offsets are days-ago (0 = today). */
    buildEvents: (now: Date) => SeedEvent[]
}

type SeedEvent = {
    eventType: string
    title: string
    description?: string
    eventData?: Record<string, unknown>
    /** Days ago from `now`. Fractional ok (0.5 = 12h ago). */
    daysAgo: number
    /** Hour-of-day override (0-23). Defaults to 18 (6pm). */
    hour?: number
}

const SEED_SOURCE = 'lattice-demo-seed'
const EXTERNAL_SYSTEM_KEY = 'lattice-demo'

// ─── CLI parsing ─────────────────────────────────────────────────────

function parseArgs(argv: string[]): Args {
    const flags: Record<string, string> = {}
    for (const a of argv.slice(2)) {
        const m = /^--([^=]+)=(.*)$/.exec(a)
        if (m) flags[m[1]] = m[2]
        else if (a.startsWith('--')) flags[a.slice(2)] = 'true'
    }
    const get = (cli: string, env: string) =>
        flags[cli] ?? process.env[env] ?? ''
    const baseUrl = get('base-url', 'LATTICE_DEMO_BASE_URL') || 'http://localhost:3000'
    const projectId = get('project-id', 'LATTICE_DEMO_PROJECT_ID')
    const chatbotId = get('chatbot-id', 'LATTICE_DEMO_CHATBOT_ID')
    const token = get('token', 'LATTICE_DEMO_TOKEN')
    if (!projectId || !chatbotId || !token) {
        die(
            'Missing required args. Pass --project-id, --chatbot-id, --token (or set LATTICE_DEMO_PROJECT_ID / LATTICE_DEMO_CHATBOT_ID / LATTICE_DEMO_TOKEN).',
        )
    }
    // /api is the nginx-stripped prefix in deployed envs (QA, prod). Set
    // --api-prefix= (empty) when hitting the backend directly on
    // http://localhost:3000.
    const apiPrefixRaw = flags['api-prefix'] ?? process.env.LATTICE_DEMO_API_PREFIX ?? '/api'
    const apiPrefix = apiPrefixRaw.replace(/\/$/, '')
    return {
        baseUrl: baseUrl.replace(/\/$/, ''),
        apiPrefix,
        projectId,
        chatbotId,
        token,
        skipExtract: flags['skip-extract'] === 'true',
        skipMonitor: flags['skip-monitor'] === 'true',
    }
}

function die(msg: string): never {
    process.stderr.write(`error: ${msg}\n`)
    process.exit(1)
}

// ─── HTTP ────────────────────────────────────────────────────────────

async function api<T>(
    args: Args,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
): Promise<T> {
    const url = `${args.baseUrl}${path}`
    // Fastify rejects empty bodies when content-type is application/json,
    // so we send `{}` for POSTs with no payload (the monitor tick endpoint).
    const wantsBody = method === 'POST'
    const res = await fetch(url, {
        method,
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${args.token}`,
        },
        body: wantsBody ? JSON.stringify(body ?? {}) : undefined,
    })
    const text = await res.text()
    if (!res.ok) {
        throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`)
    }
    if (!text) return {} as T
    try {
        return JSON.parse(text) as T
    }
    catch {
        return text as unknown as T
    }
}

// ─── Personas ────────────────────────────────────────────────────────

const PERSONAS: Persona[] = [
    {
        key: 'sarah-friday-pizza',
        name: 'Sarah (Demo) Friday-Pizza',
        email: 'sarah.demo+lattice@example.com',
        phone: '+15555550101',
        demonstrates: 'recurring_purchase + day_of_week + time_of_day + product_preference',
        buildEvents: (now) => {
            // 8 weekly Friday-evening pizza orders, most recent ~3 days ago.
            const events: SeedEvent[] = []
            for (let i = 0; i < 8; i++) {
                const daysAgo = 3 + i * 7
                events.push({
                    eventType: 'purchase',
                    title: 'Order — Pepperoni pizza + Coke',
                    eventData: {
                        total: 24.5 + (i % 3) * 0.5,
                        currency: 'USD',
                        items: [
                            { name: 'Pepperoni pizza (large)', qty: 1, price: 18.0 },
                            { name: 'Coke (2L)', qty: 1, price: 4.5 },
                        ],
                    },
                    daysAgo,
                    hour: 18, // 6pm
                })
            }
            return events
        },
    },
    {
        key: 'mike-grocery-cadence',
        name: 'Mike (Demo) 3-Day-Grocery',
        email: 'mike.demo+lattice@example.com',
        phone: '+15555550102',
        demonstrates: 'recurring_purchase (every 3 days) + product_preference',
        buildEvents: (now) => {
            const events: SeedEvent[] = []
            // 12 grocery orders on a 3-day cadence, most recent ~2 days ago.
            for (let i = 0; i < 12; i++) {
                const daysAgo = 2 + i * 3
                events.push({
                    eventType: 'purchase',
                    title: 'Grocery order — staples',
                    eventData: {
                        total: 42.0 + (i % 4) * 3,
                        currency: 'USD',
                        items: [
                            { name: 'Milk (gallon)', qty: 1, price: 4.5 },
                            { name: 'Eggs (dozen)', qty: 1, price: 5.0 },
                            { name: 'Bread', qty: 1, price: 3.5 },
                        ],
                    },
                    daysAgo,
                    hour: 11,
                })
            }
            return events
        },
    },
    {
        key: 'alex-pizza-bundle',
        name: 'Alex (Demo) Pizza+GarlicBread',
        email: 'alex.demo+lattice@example.com',
        phone: '+15555550103',
        demonstrates: 'bundle (pizza + garlic bread) + product_preference',
        buildEvents: (now) => {
            const events: SeedEvent[] = []
            // 5 mixed-day orders all featuring pizza + garlic bread together.
            for (let i = 0; i < 5; i++) {
                const daysAgo = 5 + i * 4
                events.push({
                    eventType: 'purchase',
                    title: 'Order — Pizza + Garlic bread',
                    eventData: {
                        total: 27.0,
                        currency: 'USD',
                        items: [
                            { name: 'Cheese pizza (large)', qty: 1, price: 17.0 },
                            { name: 'Garlic bread', qty: 1, price: 6.0 },
                            { name: 'Sprite (2L)', qty: 1, price: 4.0 },
                        ],
                    },
                    daysAgo,
                    hour: 19,
                })
            }
            return events
        },
    },
    {
        key: 'jen-channel-sms',
        name: 'Jen (Demo) SMS-Responder',
        email: 'jen.demo+lattice@example.com',
        phone: '+15555550104',
        demonstrates: 'channel_preference (SMS) + send_time_preference (Tuesday morning)',
        buildEvents: (now) => {
            const events: SeedEvent[] = []
            // 6 campaign sends — 4 SMS redemptions on Tuesday mornings, 2 email-sent / ignored.
            for (let i = 0; i < 4; i++) {
                const daysAgoSent = 4 + i * 7
                events.push({
                    eventType: 'campaign_sent',
                    title: 'Weekly winback (SMS)',
                    eventData: { channel: 'sms', campaignId: `demo-camp-sms-${i}` },
                    daysAgo: daysAgoSent,
                    hour: 9,
                })
                events.push({
                    eventType: 'campaign_redeemed',
                    title: 'Weekly winback (SMS) — redeemed',
                    eventData: {
                        channel: 'sms',
                        campaignId: `demo-camp-sms-${i}`,
                        promoCode: `JEN${i}`,
                    },
                    daysAgo: daysAgoSent - 0.05, // ~1h after send
                    hour: 10,
                })
            }
            for (let i = 0; i < 2; i++) {
                const daysAgoSent = 5 + i * 14
                events.push({
                    eventType: 'campaign_sent',
                    title: 'Weekly winback (email)',
                    eventData: { channel: 'email', campaignId: `demo-camp-email-${i}` },
                    daysAgo: daysAgoSent,
                    hour: 10,
                })
                events.push({
                    eventType: 'campaign_ignored',
                    title: 'Weekly winback (email) — no open',
                    eventData: { channel: 'email', campaignId: `demo-camp-email-${i}` },
                    daysAgo: daysAgoSent - 1,
                    hour: 10,
                })
            }
            return events
        },
    },
    {
        key: 'dave-overdue-weekly',
        name: 'Dave (Demo) Overdue-Weekly',
        email: 'dave.demo+lattice@example.com',
        phone: '+15555550105',
        demonstrates: 'recurring_purchase BUT last expected fire is overdue → produces pattern_break on next monitor tick',
        buildEvents: (now) => {
            const events: SeedEvent[] = []
            // 6 weekly orders with the most recent ~14 days ago (so the
            // weekly pattern's nextExpectedAt is ~7 days in the past →
            // monitor flags a break immediately).
            for (let i = 0; i < 6; i++) {
                const daysAgo = 14 + i * 7
                events.push({
                    eventType: 'purchase',
                    title: 'Weekly grocery run',
                    eventData: {
                        total: 65.0,
                        currency: 'USD',
                        items: [
                            { name: 'Coffee (1lb)', qty: 1, price: 14.0 },
                            { name: 'Sandwich pack', qty: 2, price: 8.5 },
                            { name: 'Yogurt (4-pack)', qty: 1, price: 5.5 },
                        ],
                    },
                    daysAgo,
                    hour: 12,
                })
            }
            return events
        },
    },
]

// ─── Seeding ─────────────────────────────────────────────────────────

type Contact = {
    id: string
    name: string
    externalIds?: Record<string, string> | null
}

async function findOrCreateContact(args: Args, p: Persona): Promise<{ contact: Contact, created: boolean }> {
    const res = await api<{ contact: Contact | null, created: boolean }>(
        args,
        'POST',
        `${args.apiPrefix}/v1/projects/${args.projectId}/contacts/lookup`,
        {
            externalId: { systemKey: EXTERNAL_SYSTEM_KEY, value: p.key },
            autoCreate: true,
            chatbotId: args.chatbotId,
            defaults: {
                name: p.name,
                tags: ['lattice-demo'],
            },
        },
    )
    if (!res.contact) throw new Error(`lookup failed for ${p.key}: contact null`)
    return { contact: res.contact, created: res.created }
}

async function existingDemoEventCount(args: Args, contactId: string): Promise<number> {
    // The list endpoint returns up to `limit` events. We only need to
    // know whether ANY event with our seed source exists — if even one
    // shows up in the most-recent 100, the contact has been seeded.
    const res = await api<{ data?: Array<{ source?: string | null }> } | Array<{ source?: string | null }>>(
        args,
        'GET',
        `${args.apiPrefix}/v1/projects/${args.projectId}/contact-events?contactId=${encodeURIComponent(contactId)}&limit=100`,
    )
    const list = Array.isArray(res) ? res : (res.data ?? [])
    return list.filter(e => e.source === SEED_SOURCE).length
}

function occurredAtFor(now: Date, daysAgo: number, hour = 18): string {
    const d = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000)
    d.setUTCHours(hour, 0, 0, 0)
    return d.toISOString()
}

async function seedEvents(args: Args, contactId: string, persona: Persona, now: Date) {
    const events = persona.buildEvents(now)
    let posted = 0
    for (const ev of events) {
        await api(args, 'POST', `${args.apiPrefix}/v1/projects/${args.projectId}/contact-events`, {
            contactId,
            eventType: ev.eventType,
            title: ev.title,
            description: ev.description,
            eventData: ev.eventData,
            occurredAt: occurredAtFor(now, ev.daysAgo, ev.hour),
            source: SEED_SOURCE,
        })
        posted++
    }
    return posted
}

// ─── Lattice triggers ────────────────────────────────────────────────

async function triggerExtract(args: Args) {
    return api<{ contactsScanned: number, patternsExtracted: number, patternsSuperseded: number, durationMs: number }>(
        args,
        'POST',
        `${args.apiPrefix}/v1/projects/${args.projectId}/lattice/patterns/extract`,
        { force: true, windowDays: 90 },
    )
}

async function triggerMonitorTick(args: Args) {
    return api<unknown>(args, 'POST', `${args.apiPrefix}/v1/projects/${args.projectId}/lattice/monitor/tick`)
}

// ─── Main ────────────────────────────────────────────────────────────

async function main() {
    const args = parseArgs(process.argv)
    const now = new Date()

    process.stdout.write(`Lattice demo seed — ${args.baseUrl}\n`)
    process.stdout.write(`  project: ${args.projectId}\n`)
    process.stdout.write(`  chatbot: ${args.chatbotId}\n\n`)

    const summary: Array<{ persona: string, contactId: string, created: boolean, eventsPosted: number, demonstrates: string }> = []

    for (const persona of PERSONAS) {
        process.stdout.write(`• ${persona.key}\n`)
        const { contact, created } = await findOrCreateContact(args, persona)
        process.stdout.write(`    contact: ${contact.id} (${created ? 'created' : 'existing'})\n`)
        const existing = await existingDemoEventCount(args, contact.id)
        let posted = 0
        if (existing > 0) {
            process.stdout.write(`    skipped events: ${existing} demo events already present\n`)
        }
        else {
            posted = await seedEvents(args, contact.id, persona, now)
            process.stdout.write(`    posted ${posted} events\n`)
        }
        summary.push({
            persona: persona.key,
            contactId: contact.id,
            created,
            eventsPosted: posted,
            demonstrates: persona.demonstrates,
        })
    }

    if (!args.skipExtract) {
        process.stdout.write(`\n→ triggering /lattice/patterns/extract (force=true, windowDays=90)\n`)
        const r = await triggerExtract(args)
        process.stdout.write(`  scanned=${r.contactsScanned} extracted=${r.patternsExtracted} superseded=${r.patternsSuperseded} (${r.durationMs}ms)\n`)
    }

    if (!args.skipMonitor) {
        process.stdout.write(`\n→ triggering /lattice/monitor/tick\n`)
        const r = await triggerMonitorTick(args)
        process.stdout.write(`  ${JSON.stringify(r)}\n`)
    }

    process.stdout.write(`\n─── Summary ─────────────────────────────────\n`)
    for (const s of summary) {
        process.stdout.write(`  ${s.persona}\n`)
        process.stdout.write(`    contactId: ${s.contactId}\n`)
        process.stdout.write(`    demonstrates: ${s.demonstrates}\n`)
    }

    const uiBase = args.baseUrl
    process.stdout.write(`\n─── Visit ──────────────────────────────────\n`)
    process.stdout.write(`  Break queue:    ${uiBase}/projects/${args.projectId}/lattice-break-queue\n`)
    process.stdout.write(`  Memory search:  ${uiBase}/projects/${args.projectId}/lattice-search\n`)
    for (const s of summary) {
        process.stdout.write(`  ${s.persona.padEnd(28)} ${uiBase}/projects/${args.projectId}/lattice-contacts/${s.contactId}\n`)
    }
    process.stdout.write(`\nCleanup: bun run scripts/lattice-demo-purge.ts (same auth args)\n`)
}

main().catch(err => {
    process.stderr.write(`\nfailed: ${err instanceof Error ? err.message : String(err)}\n`)
    process.exit(1)
})
