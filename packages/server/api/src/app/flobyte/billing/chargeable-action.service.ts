import {
    ChargeableAction,
    ChargeableActionCategory,
    ChargeableActionSlug,
    ChargeableActionUnit,
    UpsertChargeableActionRequest,
    isNil,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { ChargeableActionEntity } from './chargeable-action.entity'

export const chargeableActionRepo = repoFactory(ChargeableActionEntity)

/**
 * Coerce the row into the shared response shape. Normalizes `metadata`
 * (column is nullable; some legacy rows have null) and guarantees
 * `created` / `updated` are ISO strings (TypeORM may hand back Date
 * objects depending on driver version, which trips Fastify's
 * Type.String() response check).
 */
function normalizeRow(row: ChargeableAction): ChargeableAction {
    const r = row as unknown as { created: Date | string, updated: Date | string }
    const isoCreated = r.created instanceof Date ? r.created.toISOString() : (typeof r.created === 'string' ? r.created : new Date().toISOString())
    const isoUpdated = r.updated instanceof Date ? r.updated.toISOString() : (typeof r.updated === 'string' ? r.updated : isoCreated)
    return {
        ...row,
        metadata: row.metadata ?? null,
        created: isoCreated,
        updated: isoUpdated,
    }
}

export const chargeableActionService = (log: FastifyBaseLogger) => ({
    async list(params: { category?: ChargeableActionCategory, enabled?: boolean } = {}): Promise<ChargeableAction[]> {
        const where: Record<string, unknown> = {}
        if (!isNil(params.category)) where.category = params.category
        if (!isNil(params.enabled)) where.enabled = params.enabled
        const rows = await chargeableActionRepo().find({
            where,
            order: { category: 'ASC', displayName: 'ASC' },
        })
        return rows.map(normalizeRow)
    },

    async getBySlug(slug: string): Promise<ChargeableAction | null> {
        const row = await chargeableActionRepo().findOneBy({ slug })
        return row ? normalizeRow(row) : null
    },

    /**
     * Required when threading cost into UI flows. Throws if the slug is
     * unknown — better than silently no-op when an operator is about to
     * be shown a price tag.
     */
    async getBySlugOrThrow(slug: string): Promise<ChargeableAction> {
        const row = await chargeableActionRepo().findOneBy({ slug })
        if (isNil(row)) {
            throw new Error(`chargeable_action not found for slug: ${slug}`)
        }
        return normalizeRow(row)
    },

    /**
     * Resolve the Stripe Price ID for a chargeable. Prefers the row in
     * chargeable_action (super-admin editable via the pricing page),
     * falls back to the env var the platform booted with. Returns null
     * when neither is set — caller decides whether that's a no-op or a
     * hard error.
     *
     * Note: this is intentionally a direct repo lookup (no normalizeRow
     * round-trip) — we only need the Stripe Price ID string and this
     * runs on every quantity-update / new-subscription path.
     */
    async resolveStripePriceId(slug: ChargeableActionSlug, envFallback: string | undefined): Promise<string | null> {
        const row = await chargeableActionRepo().findOneBy({ slug })
        const fromRow = row?.stripePriceId
        if (!isNil(fromRow) && fromRow.length > 0) return fromRow
        if (!isNil(envFallback) && envFallback.length > 0) return envFallback
        return null
    },

    async upsert(params: UpsertChargeableActionRequest): Promise<ChargeableAction> {
        const existing = await chargeableActionRepo().findOneBy({ slug: params.slug })
        const next = {
            slug: params.slug,
            displayName: params.displayName,
            description: params.description ?? existing?.description ?? null,
            category: params.category,
            unit: params.unit,
            vendorCostCents: params.vendorCostCents,
            retailCostCents: params.retailCostCents,
            stripePriceId: params.stripePriceId ?? existing?.stripePriceId ?? null,
            stripeMeterEventName: params.stripeMeterEventName ?? existing?.stripeMeterEventName ?? null,
            enabled: params.enabled ?? existing?.enabled ?? true,
            metadata: (params.metadata ?? existing?.metadata ?? {}) as Record<string, unknown>,
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await chargeableActionRepo().upsert(next as any, ['slug'])
        return chargeableActionRepo().findOneByOrFail({ slug: params.slug })
    },

    /**
     * Idempotent seed. Runs at boot. Inserts default rows for known
     * chargeables so a fresh install has a baseline price list. Will NOT
     * overwrite existing rows (operators may have tweaked their pricing).
     */
    async seedDefaults(): Promise<void> {
        const repo = chargeableActionRepo()
        let inserted = 0
        for (const def of DEFAULT_CHARGEABLES) {
            const existing = await repo.findOneBy({ slug: def.slug })
            if (existing) continue
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await repo.insert({
                slug: def.slug,
                displayName: def.displayName,
                description: def.description ?? null,
                category: def.category,
                unit: def.unit,
                vendorCostCents: def.vendorCostCents,
                retailCostCents: def.retailCostCents,
                stripePriceId: def.stripePriceId ?? null,
                stripeMeterEventName: def.stripeMeterEventName ?? null,
                enabled: def.enabled !== false,
                metadata: (def.metadata ?? {}) as Record<string, unknown>,
            } as any)
            inserted += 1
        }
        log.info({ inserted, total: DEFAULT_CHARGEABLES.length }, '[chargeable-action] Seeded defaults')
    },
})

/**
 * Baseline price list. Costs are in CENTS (no floats).
 *
 * Vendor costs as of 2026-04 — adjust if Twilio raises prices.
 * Retail prices target ~3-4x markup on passthroughs to cover support,
 * billing risk, and platform engineering. Tune per operator preference.
 */
const DEFAULT_CHARGEABLES: Array<UpsertChargeableActionRequest & { slug: ChargeableActionSlug }> = [
    // ── SMS / A2P 10DLC ──────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.A2P_BRAND_REGISTRATION,
        displayName: 'A2P Brand Registration',
        description: 'One-time fee to register your business with The Campaign Registry. Required before sending any SMS to US carriers.',
        category: ChargeableActionCategory.SMS_COMPLIANCE,
        unit: ChargeableActionUnit.ONE_TIME,
        vendorCostCents: 4_00,        // $4 Twilio charge
        retailCostCents: 19_00,       // $19 we charge
        metadata: { vendor: 'twilio', tcrFee: true },
    },
    {
        slug: ChargeableActionSlug.A2P_CAMPAIGN_VETTING,
        displayName: 'A2P Campaign Vetting',
        description: 'One-time fee per campaign for carrier review.',
        category: ChargeableActionCategory.SMS_COMPLIANCE,
        unit: ChargeableActionUnit.ONE_TIME,
        vendorCostCents: 15_00,
        retailCostCents: 25_00,
        metadata: { vendor: 'twilio' },
    },
    {
        slug: ChargeableActionSlug.A2P_CAMPAIGN_MONTHLY,
        displayName: 'A2P Campaign Monthly',
        description: 'Monthly carrier fee per active SMS campaign.',
        category: ChargeableActionCategory.SMS_COMPLIANCE,
        unit: ChargeableActionUnit.MONTHLY,
        vendorCostCents: 10_00,
        retailCostCents: 20_00,
        metadata: { vendor: 'twilio' },
    },

    // ── Telephony ─────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.PHONE_NUMBER_MONTHLY,
        displayName: 'Phone Number',
        description: 'Monthly rental for a Twilio phone number (voice + SMS capable).',
        category: ChargeableActionCategory.TELEPHONY,
        unit: ChargeableActionUnit.MONTHLY,
        vendorCostCents: 1_15,        // ~$1.15 Twilio US local
        retailCostCents: 5_00,
        metadata: { vendor: 'twilio' },
    },
    {
        slug: ChargeableActionSlug.SMS_SEND,
        displayName: 'SMS Send',
        description: 'Per-message fee for outbound SMS to US numbers.',
        category: ChargeableActionCategory.TELEPHONY,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 1,            // ~$0.0079 + carrier fees, round to 1¢
        retailCostCents: 3,            // 3¢ retail
        stripeMeterEventName: 'sms_messages',
        metadata: { vendor: 'twilio' },
    },
    {
        slug: ChargeableActionSlug.VERIFIED_NUMBER_MONTHLY,
        displayName: 'Verified Phone Number',
        description: 'Monthly fee to register your number with carriers as a verified business — prevents "Spam Likely" labels.',
        category: ChargeableActionCategory.TELEPHONY,
        unit: ChargeableActionUnit.MONTHLY,
        vendorCostCents: 5_00,
        retailCostCents: 10_00,
        metadata: { vendor: 'twilio', usOnly: true },
    },
    {
        slug: ChargeableActionSlug.BRANDED_CALL,
        displayName: 'Branded Call',
        description: 'Per-call fee to display your verified business name + logo on the recipient\'s caller ID screen (US only).',
        category: ChargeableActionCategory.TELEPHONY,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 5,            // ~$0.05 estimated CNAM/Branded Calling cost
        retailCostCents: 10,           // 10¢ retail per outbound branded call
        stripeMeterEventName: 'branded_calls',
        metadata: { vendor: 'twilio', usOnly: true },
    },

    // ── Voice ────────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.VOICE_MINUTE,
        displayName: 'Voice Minute',
        description: 'Per-minute fee for AI voice calls. Bundles Twilio + STT (Deepgram) + LLM + TTS (ElevenLabs).',
        category: ChargeableActionCategory.VOICE,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 4,            // ~$0.04 blended per minute (Twilio 1.4¢ + STT 0.4¢ + LLM ~1¢ + TTS ~1¢)
        retailCostCents: 12,           // 12¢ retail = matches RetellAI Eleven Turbo + margin
        stripeMeterEventName: 'voice_minutes',
        metadata: { bundles: ['twilio', 'deepgram', 'litellm', 'elevenlabs'] },
    },

    // ── AI ───────────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.AI_CREDIT,
        displayName: 'AI Credit',
        description: 'Per-1k-token fee for AI inference (chatbot replies, summaries, classification, etc).',
        category: ChargeableActionCategory.AI_INFERENCE,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 50,           // ~$0.50 per 1k tokens vendor weighted
        retailCostCents: 150,          // $1.50 per 1k tokens retail (matches FLOBYTE_PRICING.creditCostPer1000)
        metadata: { unitDescription: 'per 1,000 tokens' },
    },

    // ── Identity ─────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.IDENTITY_VERIFICATION,
        displayName: 'Identity Verification',
        description: 'One-time identity verification check via Stripe Identity. Required before enabling outbound calling.',
        category: ChargeableActionCategory.IDENTITY,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 1_50,        // $1.50 Stripe Identity
        retailCostCents: 5_00,        // $5 retail
        stripeMeterEventName: 'identity_verifications',
        metadata: { vendor: 'stripe' },
    },

    // ── Lead gen ─────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.LEAD_BROWSER_MINUTE,
        displayName: 'Lead Discovery Minute',
        description: 'Per-minute fee for browser-based lead discovery (scraping, social mining via thinkfleet browser SaaS).',
        category: ChargeableActionCategory.LEAD_GEN,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 5,
        retailCostCents: 20,
        stripeMeterEventName: 'lead_browser_minutes',
        metadata: { vendor: 'thinkfleet-browser' },
    },
    {
        slug: ChargeableActionSlug.LEAD_EMAIL_LOOKUP,
        displayName: 'Lead Email Lookup',
        description: 'Per-contact fee to find + verify a business email address (Hunter / theHarvester).',
        category: ChargeableActionCategory.LEAD_GEN,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 1,
        retailCostCents: 5,
        stripeMeterEventName: 'lead_email_lookups',
    },

    // ── Email ────────────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.EMAIL_SEND,
        displayName: 'Email Send',
        description: 'Per-message fee for outbound transactional/marketing email (Postmark/Resend/SES passthrough).',
        category: ChargeableActionCategory.EMAIL,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 0,            // ~$0.0001 — round to 0
        retailCostCents: 1,            // 1¢ retail
        stripeMeterEventName: 'email_sends',
    },

    // ── Social Studio ────────────────────────────────────────────────
    {
        slug: ChargeableActionSlug.SOCIAL_AVATAR_TRAINING,
        displayName: 'AI Avatar Training',
        description: 'One-time training fee per avatar. HeyGen photo avatar with talking-photo lip-sync. Includes Stripe Identity verification.',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.ONE_TIME,
        vendorCostCents: 5_00,        // ~$5 HeyGen photo avatar one-time training cost
        retailCostCents: 19_00,       // $19 includes Identity check passthrough
        stripeMeterEventName: 'social_avatar_trainings',
        metadata: { vendor: 'heygen', includesIdentity: true },
    },
    {
        slug: ChargeableActionSlug.SOCIAL_VOICE_CLONE,
        displayName: 'AI Voice Clone',
        description: 'One-time fee to clone the operator\'s voice via ElevenLabs Instant Voice Clone. Reusable across avatars.',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.ONE_TIME,
        vendorCostCents: 1_00,        // ElevenLabs voice slot ~$5/mo amortized to ~$1 per clone for first month
        retailCostCents: 9_00,        // $9 retail
        stripeMeterEventName: 'social_voice_clones',
        metadata: { vendor: 'elevenlabs' },
    },
    {
        slug: ChargeableActionSlug.SOCIAL_VIDEO_SECOND_STANDARD,
        displayName: 'AI Video — Standard',
        description: 'Per-second fee for HeyGen standard avatar video (1080p talking-photo).',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 2,           // $1/min HeyGen → ~1.67¢/sec, round up to 2¢
        retailCostCents: 5,           // 5¢/sec retail = $3/min (3x markup)
        stripeMeterEventName: 'social_video_seconds_standard',
        metadata: { vendor: 'heygen', tier: 'standard' },
    },
    {
        slug: ChargeableActionSlug.SOCIAL_VIDEO_SECOND_PREMIUM,
        displayName: 'AI Video — Premium (Avatar IV)',
        description: 'Per-second fee for HeyGen Avatar IV (1080p high-fidelity).',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 7,           // $4/min HeyGen Avatar IV → ~6.67¢/sec, round up
        retailCostCents: 18,          // 18¢/sec retail = ~$10.80/min
        stripeMeterEventName: 'social_video_seconds_premium',
        metadata: { vendor: 'heygen', tier: 'premium', avatarIv: true },
    },
    {
        slug: ChargeableActionSlug.SOCIAL_VIDEO_SECOND_CINEMATIC,
        displayName: 'AI Video — Cinematic (Higgsfield Soul)',
        description: 'Per-second fee for Higgsfield Soul cinematic talking-head with motion control. Top-plan only.',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 14,          // ~$8/min Higgsfield blended (their Speech-to-Video tier)
        retailCostCents: 30,          // 30¢/sec retail = $18/min — premium tier pricing
        stripeMeterEventName: 'social_video_seconds_cinematic',
        metadata: { vendor: 'higgsfield', tier: 'cinematic' },
    },
    {
        slug: ChargeableActionSlug.SOCIAL_CHARACTER_SHEET,
        displayName: 'AI Character Sheet (Nanobanana 2)',
        description: 'One selfie → multi-view character reference sheet (front, profiles, full-body) via Nanobanana 2 through Higgsfield. Use as a Soul ID seed or HeyGen training input.',
        category: ChargeableActionCategory.SOCIAL_STUDIO,
        unit: ChargeableActionUnit.PER_EVENT,
        vendorCostCents: 1_00,        // ~$1 estimated Higgsfield/Nanobanana brokered cost per generation
        retailCostCents: 4_00,        // $4 retail per generation (operator can re-run for variants)
        stripeMeterEventName: 'social_character_sheets',
        metadata: { vendor: 'higgsfield', model: 'nanobanana-2' },
    },
]
