import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import { isNil, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import crypto from 'crypto'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'

import { system } from '../helper/system/system'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { billingSyncService } from './billing-sync-service'
import { licenseKeyService } from './license-key-service'
import { platformRepo } from '../platform/platform.service'
import { userService } from '../user/user-service'

/**
 * Lago webhook receiver — drives license lifecycle from subscription state.
 *
 * This deployment is wired to MemMesh's DEDICATED Lago org, so every event here
 * is a memory event — the Lago customer external_id IS the `platformId`. We keep
 * a `memory-*` plan_code prefix check only as a sanity guard for the license-key
 * lifecycle handlers (not for product isolation, which the dedicated org gives
 * us for free).
 *
 * Handled events (verified against ThinkfleetAI/lago-api SendWebhookJob):
 *   - subscription.started   → mint a license key for on-device tiers with
 *                              expiresAt = started_at + 1 year.
 *   - subscription.terminated → revoke all keys linked to this subscription
 *                               on next refresh.
 *   - invoice.created         → renewal heuristic. When the invoice references
 *                               a `memory-*` subscription whose started_at is
 *                               not within the last 30 days, treat this as a
 *                               yearly billing event and extend expiresAt by
 *                               1 year. (The Lago `subscription.subscription_billing`
 *                               event documented in some places doesn't exist
 *                               in this fork — invoice.created is the renewal
 *                               signal for recurring plans.)
 *
 * Signature verification: HMAC-SHA256 of the raw body with LAGO_WEBHOOK_SECRET,
 * sent in the `X-Lago-Signature` header. Mismatch → 401, no work done.
 */

type LagoWebhookEvent = {
    webhook_type: string
    object_type?: string
    subscription?: LagoSubscriptionPayload
    customer?: LagoCustomerPayload
    invoice?: LagoInvoicePayload
}

type LagoInvoicePayload = {
    lago_id?: string
    sequential_id?: number
    issuing_date?: string
    subscriptions?: LagoSubscriptionPayload[]
    customer?: LagoCustomerPayload
}

type LagoSubscriptionPayload = {
    lago_id?: string
    external_id?: string
    external_customer_id?: string
    plan_code?: string
    status?: string
    started_at?: string | null
    ending_at?: string | null
    terminated_at?: string | null
    billing_entity_code?: string
}

type LagoCustomerPayload = {
    lago_id?: string
    external_id?: string
    email?: string | null
    billing_entity_code?: string
}

const MEMORY_PLAN_PREFIX = 'memory-'

const ENTERPRISE_PLAN_CODES: ReadonlySet<string> = new Set([
    'memory-pro',              // includes one vertical + VPC — eligible (was memory-scale pre-mem0 rename)
    'memory-enterprise',       // includes all verticals + on-device — eligible
    'memory-vertical-health',  // vertical add-on subscription — eligible
    'memory-vertical-finance', // vertical add-on subscription — eligible
])

/** Plans that get an on-device activation code minted automatically. */
const ONDEVICE_PLAN_CODES: ReadonlySet<string> = new Set([
    'memory-enterprise',
])

function isMemoryPlanCode(code: string | undefined): boolean {
    return !!code && code.startsWith(MEMORY_PLAN_PREFIX)
}

/**
 * What a webhook event should cause. Pure, and exported, so the routing
 * decision is testable without standing up Fastify, Lago and Postgres —
 * the part that matters is WHICH events keep the engine-facing cache
 * current, and that is a decision, not an integration.
 *
 * `sync` refreshes `platform_license_state` from Lago (the engine's cap
 * table). `license` is the on-device key lifecycle, which only some
 * plans have.
 */
export type WebhookAction = {
    sync: boolean
    license: 'issue' | 'revoke' | 'renew' | null
    /** Set when the event is a subscription event with an off-vocabulary plan code. */
    unexpectedPlanCode?: string
}

export function webhookAction(
    webhookType: string,
    planCode: string | undefined,
): WebhookAction {
    if (webhookType.startsWith('subscription.')) {
        // This deployment talks ONLY to MemMesh's dedicated Lago org, so
        // every subscription event here IS a memory subscription. The
        // `memory-` prefix therefore is NOT a filter — it is a smell test.
        //
        // It used to be a filter, and that was a silent hole with the same
        // shape as the plan-code bug this branch fixes: an off-vocabulary
        // plan code (a CSM-created derived plan, a rename) meant the event
        // was dropped and the platform's cached tier just stopped tracking
        // Lago, with nothing logged and nothing failing. Now we ALWAYS
        // sync — `syncPlatform` re-reads the truth from Lago and is
        // idempotent, so syncing on an unexpected code is safe — and we
        // report the oddity so it gets looked at.
        const action: WebhookAction = {
            sync: true,
            license:
                webhookType === 'subscription.started' ? 'issue'
                    : webhookType === 'subscription.terminated' ? 'revoke'
                        : null,
        }
        if (!isMemoryPlanCode(planCode)) {
            action.unexpectedPlanCode = planCode ?? '<missing>'
        }
        return action
    }
    if (webhookType === 'invoice.created') {
        // Renewal heuristic only — the plan has not changed, so there is
        // nothing for the cap table to re-derive.
        return { sync: false, license: 'renew' }
    }
    return { sync: false, license: null }
}

export function verifySignature(rawBody: string | Buffer, header: string | undefined, secret: string): boolean {
    if (!header) return false
    // Lago signs with HMAC-SHA256 over the JSON body and Base64-encodes the
    // digest. See lago-api app/models/webhook.rb#hmac_signature:
    //   OpenSSL::HMAC.digest("sha-256", organization.hmac_key, payload.to_json)
    //   Base64.strict_encode64(hmac)
    // The header carries the raw Base64 string (no `sha256=` prefix), but we
    // strip one defensively in case Lago changes that.
    const expected = crypto
        .createHmac('sha256', secret)
        .update(typeof rawBody === 'string' ? rawBody : rawBody)
        .digest('base64')
    const supplied = header.replace(/^sha256=/, '')
    try {
        return crypto.timingSafeEqual(Buffer.from(expected, 'base64'), Buffer.from(supplied, 'base64'))
    }
    catch {
        return false
    }
}

async function resolveOwnerPlatform(
    email: string,
    log: FastifyBaseLogger,
): Promise<{ platformId: string, userId: string } | null> {
    try {
        const identity = await userIdentityService(log).getIdentityByEmail(email)
        if (isNil(identity)) {
            log.warn({ email }, 'lago-webhook: no identity for email')
            return null
        }
        const users = await userService.getByIdentityId({ identityId: identity.id })
        for (const user of users) {
            const platform = await platformRepo().findOneBy({ ownerId: user.id })
            if (platform) return { platformId: platform.id, userId: user.id }
        }
        log.warn({ email, identityId: identity.id }, 'lago-webhook: identity has no owned platform')
        return null
    }
    catch (err) {
        log.warn({ err, email }, 'lago-webhook: failed to resolve owner platform')
        return null
    }
}

async function handleSubscriptionStarted(
    sub: LagoSubscriptionPayload,
    customer: LagoCustomerPayload | undefined,
    log: FastifyBaseLogger,
): Promise<{ status: string, details?: unknown }> {
    const planCode = sub.plan_code
    const subExternalId = sub.external_id
    const customerEmail = customer?.email ?? sub.external_customer_id
    if (isNil(planCode) || isNil(subExternalId) || isNil(customerEmail)) {
        return { status: 'skipped', details: 'missing plan_code/external_id/email' }
    }
    if (!ENTERPRISE_PLAN_CODES.has(planCode)) {
        return { status: 'skipped', details: `plan ${planCode} not license-key eligible` }
    }
    const owner = await resolveOwnerPlatform(customerEmail, log)
    if (isNil(owner)) {
        return { status: 'skipped', details: 'owner platform not resolved' }
    }

    // Subscription anniversary = started_at + 1 year. Yearly renewal extends
    // this on each `subscription.subscription_billing` webhook.
    const startedAt = sub.started_at ?? new Date().toISOString()
    const expiresAt = dayjs(startedAt).add(1, 'year').toISOString()

    if (ONDEVICE_PLAN_CODES.has(planCode)) {
        // Mint a long-lived license key directly (no activation code intermediary
        // — the customer reads the raw key once from the billing portal).
        const result = await licenseKeyService(log).issue({
            platformId: owner.platformId,
            customerId: owner.userId,
            planTier: 'enterprise',
            environment: 'self_host_saas',
            memoryCap: Number.MAX_SAFE_INTEGER,
            features: ['memory.on_device', 'memory.health_vertical', 'memory.finance_vertical'],
            expiresAt,
            label: `Lago subscription ${subExternalId}`,
            lagoSubscriptionId: subExternalId,
        })
        log.info({
            event: 'lago_webhook_license_issued',
            subExternalId, planCode, expiresAt,
            licenseKeyId: result.row.id,
        }, 'lago-webhook: issued license key on subscription.started')
        return {
            status: 'issued',
            details: {
                licenseKeyId: result.row.id,
                rawKeyPreview: result.row.keyPreview,
                expiresAt,
            },
        }
    }

    // Business tier: no on-device license needed; SaaS-only access via API.
    return { status: 'skipped', details: 'plan does not include on-device' }
}

async function handleInvoiceCreated(
    invoice: LagoInvoicePayload,
    log: FastifyBaseLogger,
): Promise<{ status: string, details?: unknown }> {
    const subs = invoice.subscriptions ?? []
    // Only treat as renewal when an invoice references a memory-* subscription
    // whose started_at is older than 30 days. The first invoice fires within
    // hours of subscription.started — that's not a renewal, the initial mint
    // already set expiresAt = startedAt + 1 year.
    const renewals = subs.filter((s) =>
        isMemoryPlanCode(s.plan_code) &&
        !isNil(s.external_id) &&
        !isNil(s.started_at) &&
        dayjs(s.started_at).isBefore(dayjs().subtract(30, 'day')),
    )
    if (renewals.length === 0) {
        return { status: 'skipped', details: 'no memory-* subscription past trial-window on invoice' }
    }
    const details: Array<{ subExternalId: string, extended: number, newExpiresAt: string }> = []
    for (const sub of renewals) {
        const newExpiresAt = dayjs().add(1, 'year').toISOString()
        const extended = await licenseKeyService(log).extendExpiryByLagoSubscription(
            sub.external_id!,
            newExpiresAt,
        )
        log.info({
            event: 'lago_webhook_license_renewed',
            subExternalId: sub.external_id, newExpiresAt, extendedCount: extended,
        }, 'lago-webhook: extended license expiry on invoice.created (renewal)')
        details.push({ subExternalId: sub.external_id!, extended, newExpiresAt })
    }
    return { status: 'renewed', details }
}

async function handleSubscriptionTerminated(
    sub: LagoSubscriptionPayload,
    log: FastifyBaseLogger,
): Promise<{ status: string, details?: unknown }> {
    const subExternalId = sub.external_id
    if (isNil(subExternalId)) return { status: 'skipped', details: 'missing external_id' }
    const revoked = await licenseKeyService(log).revokeByLagoSubscription(subExternalId)
    log.info({
        event: 'lago_webhook_license_revoked',
        subExternalId, revokedCount: revoked,
    }, 'lago-webhook: revoked licenses on subscription.terminated')
    return { status: 'revoked', details: { revoked } }
}

/**
 * PLATFORM-keyed auto-sync. On any memory subscription lifecycle change, refresh
 * the engine-facing platform_license_state from Lago for the affected platform.
 *
 * MemMesh runs against its OWN dedicated Lago org, so the Lago customer
 * external_id IS the `platformId` — the payload's `external_customer_id` is the
 * platform directly. No mapping table, no reverse lookup, no email fallback.
 *
 * Fail-soft for Lago's sake: a sync failure is logged and returns a non-error
 * status — we never throw a 500 back to Lago, which would make it retry forever.
 */
async function autoSyncPlatformFromSubscription(
    sub: LagoSubscriptionPayload,
    customer: LagoCustomerPayload | undefined,
    log: FastifyBaseLogger,
): Promise<{ status: string, details?: unknown }> {
    const platformId = sub.external_customer_id ?? customer?.external_id
    if (isNil(platformId)) {
        return { status: 'skipped', details: 'missing customer external_id' }
    }

    try {
        const result = await billingSyncService(log).syncPlatform(platformId)
        log.info({
            event: 'lago_webhook_license_synced',
            platformId, planTier: result.planTier, source: result.source,
        }, 'lago-webhook: synced platform_license_state from subscription event')
        return { status: 'synced', details: { platformId, planTier: result.planTier, source: result.source } }
    }
    catch (err) {
        // Fail-soft — never 500 Lago for a sync failure (it would retry forever).
        log.error({ err, platformId }, 'lago-webhook: auto-sync failed (fail-soft)')
        return { status: 'sync_failed', details: 'sync error (logged)' }
    }
}

export const lagoWebhookController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/', WebhookRoute, async (req, reply) => {
        const secret = system.get(AppSystemProp.LAGO_WEBHOOK_SECRET)
        if (isNil(secret)) {
            req.log.warn('lago-webhook: LAGO_WEBHOOK_SECRET not configured; rejecting')
            return reply.code(401).send({ message: 'webhook receiver not configured' })
        }
        const signature = req.headers['x-lago-signature'] as string | undefined
        // Use the raw request bytes for HMAC (config.rawBody: true on the route
        // tells fastify-raw-body to capture req.rawBody). Re-stringifying the
        // parsed body would produce different bytes than Lago signed, so the
        // HMAC would never match even with the correct secret.
        const rawBody = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body)
        if (!verifySignature(rawBody, signature, secret)) {
            req.log.warn({ event: 'lago_webhook_invalid_signature' },
                'lago-webhook: signature verification failed')
            return reply.code(401).send({ message: 'invalid signature' })
        }

        const body = req.body as LagoWebhookEvent
        const webhookType = body.webhook_type ?? ''
        const sub = body.subscription
        const customer = body.customer
        const invoice = body.invoice

        // This deployment talks ONLY to MemMesh's dedicated Lago org, so every
        // subscription event is a memory event — no billing_entity_code scoping
        // needed. We keep the `memory-*` plan_code prefix check below purely as a
        // sanity guard against a misconfigured plan code.

        try {
            // subscription.* (created/started/updated/terminated): keep the
            // engine-facing platform_license_state in sync with Lago. This runs
            // for ANY memory subscription lifecycle event and is the
            // platform-keyed auto-sync. Runs ALONGSIDE the license-key lifecycle
            // handlers below (which manage on-device keys for enterprise tiers).
            const action = webhookAction(webhookType, sub?.plan_code)

            if (action.sync && sub) {
                if (action.unexpectedPlanCode) {
                    // Loud, but NOT a reason to drop the event — see
                    // `webhookAction`. A plan code the vocabulary does not
                    // know is the leading indicator of the silent-downgrade
                    // bug: the engine will refuse to resolve it too.
                    req.log.warn({
                        event: 'lago_webhook_unexpected_plan_code',
                        webhookType,
                        planCode: action.unexpectedPlanCode,
                    }, 'lago-webhook: subscription plan code is outside the known vocabulary; '
                     + 'syncing anyway. Add it to ci/billing-vocabulary.txt and the engine\'s '
                     + 'LAGO_PLAN_CODES, or the engine will refuse this platform\'s writes.')
                }

                const syncResult = await autoSyncPlatformFromSubscription(sub, customer, req.log)

                // Layer the license-key lifecycle handling on top for the
                // events that need it. Both results are returned to Lago.
                if (action.license === 'issue') {
                    const keyResult = await handleSubscriptionStarted(sub, customer, req.log)
                    return { status: 'handled', sync: syncResult, license: keyResult }
                }
                if (action.license === 'revoke') {
                    const keyResult = await handleSubscriptionTerminated(sub, req.log)
                    return { status: 'handled', sync: syncResult, license: keyResult }
                }
                // subscription.updated / .created etc.: sync only.
                return { status: 'handled', sync: syncResult }
            }

            if (action.license === 'renew' && invoice) {
                return await handleInvoiceCreated(invoice, req.log)
            }
            return { status: 'ignored', reason: `webhook_type=${webhookType} not handled` }
        }
        catch (err) {
            req.log.error({ err, webhookType }, 'lago-webhook: handler threw')
            return reply.code(500).send({ message: 'handler error' })
        }
    })

    // Customer-facing surface: enterprise subscribers see their issued license
    // key(s) in the billing.thinkfleet.ai portal (or our React UI). Returns
    // only metadata + preview — the raw key is shown ONCE at issuance time.
    app.get('/my-keys', MyKeysRoute, async (req) => {
        const principal = req.principal
        const platformId = principal.platform.id
        const customerId = principal.id
        const rows = await licenseKeyService(req.log).list(platformId, customerId)
        return rows.map((r) => ({
            id: r.id,
            keyPreview: r.keyPreview,
            planTier: r.planTier,
            environment: r.environment,
            features: r.features,
            label: r.label,
            expiresAt: r.expiresAt,
            revokedAt: r.revokedAt,
            lastUsedAt: r.lastUsedAt,
            lagoSubscriptionId: r.lagoSubscriptionId,
            created: r.created,
        }))
    })
}

const WebhookRoute = {
    // rawBody: true ensures req.rawBody contains the bytes as Lago sent them,
    // required for HMAC verification (re-serializing req.body would mismatch).
    config: { security: securityAccess.public(), rawBody: true },
    schema: {
        tags: ['lago-webhook'],
        description: 'Lago webhook receiver. Drives license-key lifecycle + platform_license_state sync from subscription events. This deployment is wired to MemMesh\'s dedicated Lago org, so every subscription event is treated as memory (no billing_entity_code scoping).',
        headers: Type.Object({
            'x-lago-signature': Type.Optional(Type.String()),
        }),
        // Body shape is intentionally permissive: Lago payloads carry many
        // fields we don't enumerate. Type.Unknown() bypasses AJV stripping
        // (the global removeAdditional: 'all' config would otherwise empty
        // the nested objects even with additionalProperties: true).
        body: Type.Object({
            webhook_type: Type.String(),
            object_type: Type.Optional(Type.String()),
            subscription: Type.Optional(Type.Unknown()),
            customer: Type.Optional(Type.Unknown()),
            invoice: Type.Optional(Type.Unknown()),
        }, { additionalProperties: true }),
    },
}

const MyKeysRoute = {
    config: {
        security: securityAccess.unscoped([PrincipalType.USER]),
    },
    schema: {
        tags: ['license'],
        description: 'List the authenticated customer\'s issued license keys. Raw key values are NEVER returned here — they are shown only once at issuance.',
    },
}
