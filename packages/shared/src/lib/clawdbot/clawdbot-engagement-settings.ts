import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Project-level engagement orchestration settings.
 *
 * Three optional flow hooks that the engagement rule executor calls
 * synchronously per contact during a rule firing:
 *
 *   1. Promo Provider Flow — called BEFORE template rendering. Returns
 *      promo code, discount type/value, expiry, optional QR code URL.
 *      The return value is merged into the template renderer extras as
 *      `promotion.*` placeholders.
 *
 *   2. Delivery Flow — called AFTER template rendering. Receives the
 *      rendered subject/body + promo data + full ContactProfile. The
 *      flow is responsible for sending the message via Twilio/SendGrid/
 *      etc and optionally registering the code with the vendor.
 *
 *   3. (future) Vendor Register Flow — separate hook for posting the
 *      sent code back to the vendor's system without going through the
 *      delivery flow. Stubbed for now to avoid future migration churn.
 *
 * Engagement rules can override any of these per-rule via fields on
 * actionConfig. The lookup order at execution time is:
 *
 *   rule.actionConfig.promoProviderFlowId
 *     OR engagement_settings.defaultPromoProviderFlowId
 *     OR null (skip promo step)
 *
 * Same for deliveryFlowId.
 */
export const ClawdbotEngagementSettings = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,

    // ─── Promo provider flow ──────────────────────────────────────
    defaultPromoProviderFlowId: Nullable(Type.String()),
    /**
     * Pinned published-version id. When set, the executor uses this
     * specific version. When null, the executor resolves the flow's
     * latest published version at call time.
     */
    defaultPromoProviderFlowVersionId: Nullable(Type.String()),
    /** Synchronous wait timeout (ms) for the promo provider flow. */
    promoProviderTimeoutMs: Type.Number(),

    // ─── Delivery flow ────────────────────────────────────────────
    defaultDeliveryFlowId: Nullable(Type.String()),
    defaultDeliveryFlowVersionId: Nullable(Type.String()),
    /** Synchronous wait timeout (ms) for the delivery flow. */
    deliveryTimeoutMs: Type.Number(),

    // ─── Vendor register flow ────────────────────────────────────
    // Fires AFTER delivery succeeds. Useful for posting the sent
    // promo code back to the vendor's system so they know to honor it.
    defaultVendorRegisterFlowId: Nullable(Type.String()),
    defaultVendorRegisterFlowVersionId: Nullable(Type.String()),
    /** Synchronous wait timeout (ms) for the vendor register flow. */
    vendorRegisterTimeoutMs: Type.Optional(Type.Number()),

    /**
     * When true, a failed promo provider call falls back to "no promo"
     * rendering (placeholders unresolved). When false, the engagement
     * dispatch for that contact is marked failed and aborts.
     */
    failOpenOnPromoError: Type.Boolean(),
    /**
     * When true, a failed delivery flow doesn't abort the dispatch —
     * the engagement still records success against the internal sinks
     * (agent dispatch, webhook, linked flow) and only the delivery
     * step is recorded as failed in the dispatch log.
     */
    failOpenOnDeliveryError: Type.Boolean(),
    /**
     * When true, a failed vendor register call doesn't abort the
     * dispatch — the delivery already happened and the sinks fire.
     * The register attempt is logged as failed for later retry.
     */
    failOpenOnVendorRegisterError: Type.Optional(Type.Boolean()),
    /**
     * Project-level deep-link base for offer redemption. When set, the
     * Lattice offer-copy generator instructs the LLM to include
     * "<claimUrlBase>/<promoCode>" in every variant so winback messages
     * carry trackable URLs instead of bare promo codes. Operators point
     * this at their existing claim landing page (or one auto-generated
     * by the landing-page-templates module). When null, the offer-copy
     * generator falls back to the platform-served /api/v1/c/:code
     * redirect endpoint so tracking still works with zero config.
     */
    claimUrlBase: Type.Optional(Nullable(Type.String({ maxLength: 512 }))),
    /**
     * Where the platform's /api/v1/c/:code redirect endpoint sends the
     * customer after recording a redemption event. Typically the cart
     * with the promo code pre-applied. When null, the redirect goes to
     * a generic platform-hosted "offer claimed" page. Per-promotion
     * `fallbackUrl` overrides this when set.
     */
    redemptionFallbackUrl: Type.Optional(Nullable(Type.String({ maxLength: 1024 }))),
})
export type ClawdbotEngagementSettings = Static<typeof ClawdbotEngagementSettings>

/**
 * Project-level engagement settings are upserted (one row per project).
 * The PATCH request accepts a partial — fields not present are left alone.
 */
export const UpdateEngagementSettingsRequest = Type.Partial(Type.Object({
    defaultPromoProviderFlowId: Nullable(Type.String()),
    defaultPromoProviderFlowVersionId: Nullable(Type.String()),
    promoProviderTimeoutMs: Type.Number({ minimum: 1000, maximum: 120_000 }),

    defaultDeliveryFlowId: Nullable(Type.String()),
    defaultDeliveryFlowVersionId: Nullable(Type.String()),
    deliveryTimeoutMs: Type.Number({ minimum: 1000, maximum: 120_000 }),

    defaultVendorRegisterFlowId: Nullable(Type.String()),
    defaultVendorRegisterFlowVersionId: Nullable(Type.String()),
    vendorRegisterTimeoutMs: Type.Number({ minimum: 1000, maximum: 120_000 }),

    failOpenOnPromoError: Type.Boolean(),
    failOpenOnDeliveryError: Type.Boolean(),
    failOpenOnVendorRegisterError: Type.Boolean(),
    claimUrlBase: Nullable(Type.String({ maxLength: 512 })),
    redemptionFallbackUrl: Nullable(Type.String({ maxLength: 1024 })),
}))
export type UpdateEngagementSettingsRequest = Static<typeof UpdateEngagementSettingsRequest>
