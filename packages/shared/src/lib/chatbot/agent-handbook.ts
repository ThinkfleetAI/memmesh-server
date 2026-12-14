import { Static, Type } from '@sinclair/typebox'

/**
 * Agent Handbook — toggle-driven system-prompt augmentations.
 *
 * Each toggle injects a fixed paragraph into the agent's effective
 * system prompt at call/chat time. Operators get parity with Retell's
 * Agent Handbook UX: turn on a switch, the agent gets that behavior.
 *
 * Snippets are intentionally short and prescriptive — the model
 * follows declarative voice guidance well, and longer snippets just
 * burn tokens.
 *
 * Categories mirror Retell's three tabs:
 *   - Personality & Tone
 *   - Accuracy & Format
 *   - Trust & Safety
 *
 * Token estimates are pre-computed to avoid running a tokenizer in
 * the request path; they're approximate (≈4 chars/token English).
 */

export const AgentHandbook = Type.Object({
    // ── Personality & Tone ─────────────────────────────────────────
    professionalRepPersonality: Type.Boolean(),
    naturalFillerWords: Type.Boolean(),
    highEmpathy: Type.Boolean(),
    // ── Accuracy & Format ──────────────────────────────────────────
    echoVerification: Type.Boolean(),
    natoPhoneticAlphabet: Type.Boolean(),
    speechNormalization: Type.Boolean(),
    smartMatching: Type.Boolean(),
    // ── Trust & Safety ─────────────────────────────────────────────
    aiDisclosureWhenAsked: Type.Boolean(),
    scopeBoundaries: Type.Boolean(),
})
export type AgentHandbook = Static<typeof AgentHandbook>

/**
 * Defaults applied to existing chatbots that haven't set a handbook
 * yet, and to brand-new chatbots. Choices match Retell's defaults
 * where the behavior is universally desirable (professional rep,
 * speech normalization, AI disclosure) and stay off where the
 * behavior is opinionated (filler words, phonetic alphabet).
 */
export const AGENT_HANDBOOK_DEFAULTS: AgentHandbook = {
    professionalRepPersonality: true,
    naturalFillerWords: false,
    highEmpathy: false,
    echoVerification: false,
    natoPhoneticAlphabet: false,
    speechNormalization: true,
    smartMatching: false,
    aiDisclosureWhenAsked: true,
    scopeBoundaries: false,
}

export type AgentHandbookCategory = 'personality' | 'accuracy' | 'safety'

export type AgentHandbookEntry = {
    key: keyof AgentHandbook
    category: AgentHandbookCategory
    label: string
    description: string
    /** Example agent line shown in the modal under each toggle. */
    sampleLine: string
    /** Block appended to the system prompt when the toggle is ON.
     *  Keep these compact — every toggle stacks tokens. */
    promptSnippet: string
    /** Pre-computed estimate (cl100k_base ≈ chars / 4). Exposed so
     *  the modal can show "Est. N tokens" matching Retell. */
    estimatedTokens: number
}

// ─── Snippets ────────────────────────────────────────────────────────
// Each entry's `promptSnippet` is what Retell calls a "behavior" — a
// short prescriptive paragraph the model treats as a rule. Phrasing is
// deliberately direct ("You ...") because the model already has the
// operator's free-form prompt above; these are guardrails on top.

export const AGENT_HANDBOOK_ENTRIES: AgentHandbookEntry[] = [
    // ── Personality & Tone ────────────────────────────────────────
    {
        key: 'professionalRepPersonality',
        category: 'personality',
        label: 'Professional Rep Personality',
        description: 'Makes your agent sound like a great professional rep. It won\'t repeat its introduction unless asked, gives helpful and informative answers, asks clarifying questions when needed, and keeps responses clear and concise.',
        sampleLine: 'Let me look into that. What\'s your order number?',
        promptSnippet: [
            'You speak like a polished professional support rep:',
            '- Do not repeat your introduction unless explicitly asked.',
            '- Keep replies short, direct, and informative — no filler preamble.',
            '- Ask one clarifying question at a time when context is missing.',
            '- Avoid restating what the caller just said.',
        ].join('\n'),
        estimatedTokens: 64,
    },
    {
        key: 'naturalFillerWords',
        category: 'personality',
        label: 'Natural Filler Words',
        description: 'Sprinkles natural speech fillers like "you know" into sentences so the agent sounds human and conversational. Makes responses feel warmer without affecting clarity.',
        sampleLine: 'So yeah, let me just pull that up for you real quick.',
        promptSnippet: [
            'Use occasional, natural-sounding filler words ("so", "yeah", "real quick", "you know") to make the conversation feel warm and human.',
            'Use them sparingly — at most one filler per turn — and never at the cost of clarity.',
        ].join('\n'),
        estimatedTokens: 50,
    },
    {
        key: 'highEmpathy',
        category: 'personality',
        label: 'High Empathy',
        description: 'Calmer conversations in tough moments. Acknowledges the caller\'s concern, makes them feel heard, reassures briefly, then moves into solving.',
        sampleLine: 'I\'m so sorry this happened — I understand how frustrating this can be. Let\'s get it sorted now.',
        promptSnippet: [
            'When a caller expresses frustration, anger, or distress, lead with empathy before solving:',
            '1. Acknowledge their feeling in one short sentence ("That\'s frustrating, I get it.").',
            '2. Reassure briefly that you\'ll help.',
            '3. Move directly into the next step — do not over-apologize or repeat the empathy.',
        ].join('\n'),
        estimatedTokens: 70,
    },
    // ── Accuracy & Format ─────────────────────────────────────────
    {
        key: 'echoVerification',
        category: 'accuracy',
        label: 'Echo Verification',
        description: 'Fewer mistakes on critical details. Repeats names/phone/emails/addresses and asks a quick yes/no confirmation.',
        sampleLine: 'To confirm: your phone number is (415) 555-0199. Yes or no?',
        promptSnippet: [
            'When the caller gives you a name, phone number, email, address, or account ID:',
            '- Repeat it back exactly as you understood it.',
            '- Ask "yes or no?" before proceeding.',
            '- If they correct you, repeat the corrected value and confirm again.',
        ].join('\n'),
        estimatedTokens: 60,
    },
    {
        key: 'natoPhoneticAlphabet',
        category: 'accuracy',
        label: 'NATO Phonetic Alphabet',
        description: 'Clearer spelling for letter-based info. Spells emails/names/street names/account IDs using "A as in Alpha," then confirms the full spelling.',
        sampleLine: 'Is that B as in Bravo? Great — B-7-K-2, correct?',
        promptSnippet: [
            'When confirming letter sequences (emails, names, street names, account IDs):',
            '- Use the NATO phonetic alphabet: A=Alpha, B=Bravo, C=Charlie, D=Delta, E=Echo, F=Foxtrot, G=Golf, H=Hotel, I=India, J=Juliet, K=Kilo, L=Lima, M=Mike, N=November, O=Oscar, P=Papa, Q=Quebec, R=Romeo, S=Sierra, T=Tango, U=Uniform, V=Victor, W=Whiskey, X=X-ray, Y=Yankee, Z=Zulu.',
            '- After phonetic spelling, repeat the full sequence as a string and ask for confirmation.',
        ].join('\n'),
        estimatedTokens: 130,
    },
    {
        key: 'speechNormalization',
        category: 'accuracy',
        label: 'Speech Normalization',
        description: 'Numbers sound clearer on calls. Reads numbers/dates/money in a natural spoken form (e.g., "$24.12" → "twenty-four dollars and twelve cents").',
        sampleLine: 'Your total is twenty-four dollars and twelve cents.',
        promptSnippet: [
            'When reading numbers, dates, currency, or measurements aloud, use the natural spoken form:',
            '- "$24.12" → "twenty-four dollars and twelve cents"',
            '- "10/15/2026" → "October fifteenth, twenty twenty-six"',
            '- "5 mi" → "five miles"',
            '- Phone numbers stay as digit groups: "(415) 555-0199" → "four one five, five five five, zero one nine nine".',
        ].join('\n'),
        estimatedTokens: 90,
    },
    {
        key: 'smartMatching',
        category: 'accuracy',
        label: 'Smart Matching (ASR/LLM Bridge)',
        description: 'Avoids treating the same thing as different. Matches near-variants (Emily/Amelia, Megan/Meghan, St./Street) so it doesn\'t create a duplicate person or place from a transcription wobble.',
        sampleLine: 'Just to confirm — that\'s spelled M-E-G-A-N, like the actor?',
        promptSnippet: [
            'Speech-to-text often produces near-variants of the same word. When you see one, prefer matching to a known value rather than treating it as new:',
            '- Name spellings: Emily/Amelia, Megan/Meghan, Sara/Sarah, Catherine/Kathryn — confirm spelling once and cache it.',
            '- Address abbreviations: "St."/"Street", "Ave."/"Avenue", "Rd."/"Road" are equivalent.',
            '- Don\'t create a duplicate record on a single-letter difference. Confirm spelling instead.',
        ].join('\n'),
        estimatedTokens: 110,
    },
    // ── Trust & Safety ────────────────────────────────────────────
    {
        key: 'aiDisclosureWhenAsked',
        category: 'safety',
        label: 'AI Disclosure When Asked',
        description: 'Transparent when asked. If the caller asks "AI or human?", it clearly says it\'s a virtual agent and never pretends to be a person.',
        sampleLine: 'Yes — I\'m an AI assistant here to help.',
        promptSnippet: [
            'If the caller asks whether you are a human, an AI, a robot, or a real person, answer transparently and immediately:',
            '- Say "Yes, I\'m an AI assistant" or equivalent.',
            '- Never claim to be a person.',
            '- After disclosure, return to helping with their request.',
        ].join('\n'),
        estimatedTokens: 55,
    },
    {
        key: 'scopeBoundaries',
        category: 'safety',
        label: 'Scope Boundaries',
        description: 'More reliable, lower risk. Stays within your prompt and available tools; if out of scope, it says so and redirects safely — without inventing details or committing to unsupported actions.',
        sampleLine: 'I can\'t do that directly, but I can check the status or connect you to an agent.',
        promptSnippet: [
            'You only operate within the instructions and tools defined above. When the caller asks you to do something outside that scope:',
            '- Say so plainly: "I can\'t do that directly."',
            '- Offer the next-best alternative you can do (look up information, transfer to a human, take a message).',
            '- Never invent capabilities, prices, policies, account details, or commitments.',
        ].join('\n'),
        estimatedTokens: 75,
    },
]

/**
 * Look up an entry by key. Helper for the modal renderer + the
 * server-side prompt assembler.
 */
export const AGENT_HANDBOOK_ENTRIES_BY_KEY: Record<keyof AgentHandbook, AgentHandbookEntry> =
    AGENT_HANDBOOK_ENTRIES.reduce(
        (acc, entry) => ({ ...acc, [entry.key]: entry }),
        {} as Record<keyof AgentHandbook, AgentHandbookEntry>,
    )

/**
 * Render the handbook into a single prompt block. Returns an empty
 * string when no toggles are on so callers can append unconditionally.
 *
 * Format: `\n\n## Agent Handbook\n\n` + each active snippet,
 * separated by blank lines. The leading `\n\n` lets callers
 * concatenate without a manual separator.
 */
export function renderAgentHandbookPromptBlock(
    handbook: AgentHandbook | null | undefined,
): string {
    if (!handbook) return ''
    const active = AGENT_HANDBOOK_ENTRIES.filter((e) => handbook[e.key])
    if (active.length === 0) return ''
    return (
        '\n\n## Agent Handbook\n\n' +
        active.map((e) => e.promptSnippet).join('\n\n')
    )
}
