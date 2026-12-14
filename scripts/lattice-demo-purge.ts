/**
 * Lattice demo purge — undoes everything seeded by
 * scripts/lattice-demo-seed.ts in the target project.
 *
 * Lookup is keyed by externalIds[lattice-demo] = <persona-key>, so this
 * script will only delete contacts the seeder created (no risk of
 * touching unrelated contacts that happen to share a name/email).
 *
 * Usage matches lattice-demo-seed.ts:
 *   bun run scripts/lattice-demo-purge.ts \
 *     --base-url=http://localhost:3000 \
 *     --project-id=yFBR4zBuxC6hskRQrNOVz \
 *     --chatbot-id=<some-chatbot-id> \
 *     --token=<api-token>
 */

type Args = {
    baseUrl: string
    apiPrefix: string
    projectId: string
    chatbotId: string
    token: string
}

const PERSONA_KEYS = [
    'sarah-friday-pizza',
    'mike-grocery-cadence',
    'alex-pizza-bundle',
    'jen-channel-sms',
    'dave-overdue-weekly',
]

const SEED_SOURCE = 'lattice-demo-seed'
const EXTERNAL_SYSTEM_KEY = 'lattice-demo'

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
        process.stderr.write('error: missing --project-id / --chatbot-id / --token\n')
        process.exit(1)
    }
    const apiPrefix = (flags['api-prefix'] ?? process.env.LATTICE_DEMO_API_PREFIX ?? '/api').replace(/\/$/, '')
    return {
        baseUrl: baseUrl.replace(/\/$/, ''),
        apiPrefix,
        projectId,
        chatbotId,
        token,
    }
}

async function api<T>(
    args: Args,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
): Promise<T> {
    const url = `${args.baseUrl}${path}`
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

async function findContact(args: Args, key: string): Promise<{ id: string } | null> {
    const res = await api<{ contact: { id: string } | null }>(
        args,
        'POST',
        `${args.apiPrefix}/v1/projects/${args.projectId}/contacts/lookup`,
        {
            externalId: { systemKey: EXTERNAL_SYSTEM_KEY, value: key },
            // autoCreate omitted — pure lookup.
        },
    )
    return res.contact
}

async function listEvents(args: Args, contactId: string): Promise<Array<{ id: string, source?: string | null }>> {
    // Pull as much as one page allows; for the demo personas the seeder
    // posts at most ~24 events each, well under the 100-event cap.
    const res = await api<{ data?: Array<{ id: string, source?: string | null }> } | Array<{ id: string, source?: string | null }>>(
        args,
        'GET',
        `${args.apiPrefix}/v1/projects/${args.projectId}/contact-events?contactId=${encodeURIComponent(contactId)}&limit=100`,
    )
    return Array.isArray(res) ? res : (res.data ?? [])
}

async function deleteEvent(args: Args, eventId: string) {
    await api(args, 'DELETE', `${args.apiPrefix}/v1/projects/${args.projectId}/contact-events/${eventId}`)
}

async function deleteContact(args: Args, contactId: string) {
    await api(args, 'DELETE', `${args.apiPrefix}/v1/projects/${args.projectId}/chatbots/${args.chatbotId}/contacts/${contactId}`)
}

async function main() {
    const args = parseArgs(process.argv)
    process.stdout.write(`Lattice demo purge — ${args.baseUrl}\n`)
    process.stdout.write(`  project: ${args.projectId}\n\n`)

    let contactsDeleted = 0
    let eventsDeleted = 0
    let missingPersonas = 0

    for (const key of PERSONA_KEYS) {
        const contact = await findContact(args, key)
        if (!contact) {
            process.stdout.write(`• ${key}: not found, skipping\n`)
            missingPersonas++
            continue
        }
        process.stdout.write(`• ${key}: ${contact.id}\n`)

        const events = await listEvents(args, contact.id)
        const seedEvents = events.filter(e => e.source === SEED_SOURCE)
        for (const ev of seedEvents) {
            await deleteEvent(args, ev.id)
            eventsDeleted++
        }
        process.stdout.write(`    deleted ${seedEvents.length} demo events\n`)

        await deleteContact(args, contact.id)
        contactsDeleted++
        process.stdout.write(`    deleted contact\n`)
    }

    process.stdout.write(`\n─── Done ───────────────────────────────────\n`)
    process.stdout.write(`  contacts deleted: ${contactsDeleted}\n`)
    process.stdout.write(`  events deleted:   ${eventsDeleted}\n`)
    if (missingPersonas > 0) {
        process.stdout.write(`  personas not found: ${missingPersonas}\n`)
    }
    process.stdout.write(`\nNote: BehaviorPattern memory items remain — they'll be marked\n`)
    process.stdout.write(`SUPERSEDED on the next /lattice/patterns/extract run for the project.\n`)
}

main().catch(err => {
    process.stderr.write(`\nfailed: ${err instanceof Error ? err.message : String(err)}\n`)
    process.exit(1)
})
