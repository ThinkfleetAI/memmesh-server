import { assertNotNullOrUndefined, isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { WorkerSystemProp } from '@activepieces/server-shared'
import { system } from '../../helper/system/system'
import { floByteBillingService, floBytePlanRepo } from './billing.service'
import { floByteStripeService } from './stripe.service'

const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL)

/**
 * Stripe Identity wrapper — KYC gate for outbound calling.
 *
 * - startSession(): creates a VerificationSession for the platform's
 *   Stripe customer + returns the hosted URL the operator visits to
 *   submit their ID. Reuses an existing pending session id if one is
 *   already on the plan row, so refresh / popup-blocker recoveries don't
 *   create duplicate $1.50 charges.
 * - markVerified(): called from the Stripe webhook on
 *   identity.verification_session.verified — flips identityVerifiedAt.
 * - isVerified(): cheap read from the plan row, used by outbound-call
 *   gating middleware (next milestone wires that in).
 *
 * Pricing passthrough is handled by chargeable_action / metering layer,
 * not here.
 */
export const stripeIdentityService = (log: FastifyBaseLogger) => ({
    async startSession(params: { platformId: string }): Promise<{ url: string, sessionId: string }> {
        const { platformId } = params
        const plan = await floByteBillingService(log).getOrCreateForPlatform(platformId)

        const stripe = floByteStripeService(log).getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        // Reuse an active pending session if one exists. Stripe charges
        // $1.50 every time a session passes verification — duplicating
        // sessions on every "Start verification" click would burn money.
        if (plan.identityVerificationSessionId && !plan.identityVerifiedAt) {
            try {
                const existing = await stripe.identity.verificationSessions.retrieve(
                    plan.identityVerificationSessionId,
                )
                if (existing.status === 'requires_input' || existing.status === 'processing') {
                    const url = existing.url
                    if (url) return { url, sessionId: existing.id }
                }
            }
            catch (err) {
                log.warn({ err, platformId }, '[stripe-identity] Existing session unreadable, creating fresh')
            }
        }

        const session = await stripe.identity.verificationSessions.create({
            type: 'document',
            metadata: { platformId },
            return_url: `${frontendUrl}/platform/setup/billing?identity=success`,
            options: {
                document: {
                    require_matching_selfie: true,
                },
            },
        })

        await floBytePlanRepo().update(
            { platformId },
            { identityVerificationSessionId: session.id },
        )

        const url = session.url
        assertNotNullOrUndefined(url, 'Stripe Identity returned no hosted URL')

        log.info({ platformId, sessionId: session.id }, '[stripe-identity] Verification session created')
        return { url, sessionId: session.id }
    },

    /**
     * Webhook handler: flips identityVerifiedAt on success. Idempotent —
     * Stripe retries on 5xx, so we tolerate being called twice for the
     * same session.
     */
    async markVerified(params: { platformId: string, sessionId: string }): Promise<void> {
        const { platformId, sessionId } = params
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            log.warn({ platformId, sessionId }, '[stripe-identity] markVerified: no plan row')
            return
        }
        if (plan.identityVerifiedAt) {
            // Already verified — no-op.
            return
        }
        await floBytePlanRepo().update(
            { platformId },
            {
                identityVerifiedAt: new Date().toISOString(),
                identityVerificationSessionId: sessionId,
            },
        )
        log.info({ platformId, sessionId }, '[stripe-identity] Platform marked verified')
    },

    async getStatus(platformId: string): Promise<{
        verified: boolean
        verifiedAt: string | null
        sessionId: string | null
    }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        return {
            verified: !isNil(plan?.identityVerifiedAt),
            verifiedAt: plan?.identityVerifiedAt ?? null,
            sessionId: plan?.identityVerificationSessionId ?? null,
        }
    },

    async isVerified(platformId: string): Promise<boolean> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        return !isNil(plan?.identityVerifiedAt)
    },
})
