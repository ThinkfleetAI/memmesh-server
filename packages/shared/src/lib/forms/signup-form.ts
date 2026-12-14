import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * SignupForm — embeddable signup widget.
 *
 * Operators define a form (fields + style + display mode) once, drop a
 * single `<script>` tag on any external page, and submissions land as
 * a Customer + StaticList membership in the configured project. The
 * script is fully self-contained (no host page dependencies, no
 * framework load) so it works on Shopify storefronts, vanilla HTML,
 * Squarespace, etc.
 *
 * v1 modes:
 *   - INLINE  — renders into a `<div id="growth-form-XYZ">` placeholder
 *   - POPUP   — renders into a fixed-position overlay, triggered by
 *               exit-intent / scroll / delay
 *   - SLIDE_IN — corner toast variant of popup
 *
 * Submissions:
 *   POST /v1/public/forms/:id/submit  → upserts Customer (source='form')
 *   + adds to targetStaticListId if set + fires OptIn pipeline.
 *
 * Embed:
 *   GET /v1/public/forms/:id.js  → self-contained loader script.
 *   The host page references it via:
 *     <script async src="https://growth.thinkfleet.ai/api/v1/public/forms/abc.js"></script>
 *   The script auto-injects either an inline form (placeholder div) or
 *   the popup container based on the form's `mode`.
 */

// ─── Field definitions ─────────────────────────────────────────────

export enum SignupFormFieldType {
    EMAIL = 'email',
    PHONE = 'phone',
    TEXT = 'text',
    SELECT = 'select',
    CHECKBOX = 'checkbox',
}

/**
 * Reserved keys map to known Customer columns so the server can
 * up-sert correctly. Anything else becomes a tag/metadata entry.
 */
export enum SignupFormReservedKey {
    EMAIL = 'email',
    PHONE = 'phone',
    FIRST_NAME = 'firstName',
    LAST_NAME = 'lastName',
}

export const SignupFormField = Type.Object({
    /** Stable identifier — used as the form-field name + payload key. */
    key: Type.String({ minLength: 1, maxLength: 64 }),
    type: Type.Enum(SignupFormFieldType),
    label: Type.String({ minLength: 1, maxLength: 200 }),
    placeholder: Type.Optional(Nullable(Type.String({ maxLength: 200 }))),
    required: Type.Boolean(),
    /** Only meaningful for SELECT — the choices the user picks from. */
    options: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 100 }))),
})
export type SignupFormField = Static<typeof SignupFormField>

// ─── Display mode + trigger ────────────────────────────────────────

export enum SignupFormMode {
    INLINE = 'inline',
    POPUP = 'popup',
    SLIDE_IN = 'slide_in',
}

export enum SignupFormTriggerType {
    /** Render immediately on script load. Default for INLINE. */
    IMMEDIATE = 'immediate',
    /** Show after the visitor's mouse exits the top of the viewport
     *  (popup/slide-in only). */
    EXIT_INTENT = 'exit_intent',
    /** Show after the visitor scrolls past N % of the page. */
    SCROLL = 'scroll',
    /** Show after N ms on page. */
    DELAY = 'delay',
}

export const SignupFormTrigger = Type.Object({
    type: Type.Enum(SignupFormTriggerType),
    /** Threshold value — % for SCROLL (1-100), ms for DELAY. Ignored
     *  for IMMEDIATE / EXIT_INTENT. */
    value: Type.Optional(Nullable(Type.Number({ minimum: 0, maximum: 600_000 }))),
    /** Once dismissed, suppress the popup for N hours on this browser
     *  (localStorage). 0 = re-show every page load. Default 168 (7d). */
    dismissSuppressionHours: Type.Optional(Type.Number({ minimum: 0, maximum: 8_760 })),
})
export type SignupFormTrigger = Static<typeof SignupFormTrigger>

// ─── Style ─────────────────────────────────────────────────────────

export const SignupFormStyle = Type.Object({
    /** Hex color for the submit button + accents. */
    primaryColor: Type.String({ pattern: '^#[0-9a-fA-F]{6}$' }),
    /** Button label, e.g. "Subscribe", "Get the discount". */
    submitLabel: Type.String({ minLength: 1, maxLength: 60 }),
    /** Shown after successful submission. Supports plain text only;
     *  HTML is stripped server-side. */
    successMessage: Type.String({ minLength: 1, maxLength: 500 }),
    /** Optional intro headline rendered above the fields. */
    headline: Type.Optional(Nullable(Type.String({ maxLength: 200 }))),
    /** Optional subheadline / supporting copy. */
    subheadline: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    /** 0-24 — corner roundness for inputs + button. */
    borderRadius: Type.Optional(Type.Number({ minimum: 0, maximum: 24 })),
})
export type SignupFormStyle = Static<typeof SignupFormStyle>

// ─── Top-level config + entity ─────────────────────────────────────

export const SignupFormConfig = Type.Object({
    fields: Type.Array(SignupFormField, { minItems: 1, maxItems: 20 }),
    style: SignupFormStyle,
    mode: Type.Enum(SignupFormMode),
    trigger: SignupFormTrigger,
    /** Customer is appended to this StaticList on submission. Null = no
     *  list membership (Customer row still created). */
    targetStaticListId: Nullable(ApId),
    /** Inline mode only: the host page must contain a `<div id="<this>">`
     *  placeholder. Defaults to `growth-form-<id>` so two embedded forms
     *  on the same page don't collide. */
    placeholderId: Type.Optional(Nullable(Type.String({ maxLength: 96 }))),
    /** When true, server marks the new Customer as `lifecycleStage:'lead'`
     *  if they don't already have one. Default true. */
    setLifecycleStageLead: Type.Optional(Type.Boolean()),
})
export type SignupFormConfig = Static<typeof SignupFormConfig>

export const SignupForm = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 200 }),
    config: SignupFormConfig,
    /** Disabled forms still resolve via embed URL but the JS short-
     *  circuits with a no-op render so a recovered link doesn't surface
     *  on a host page that didn't expect it. */
    enabled: Type.Boolean(),
    /** Cumulative counters — bumped by the public submit + embed-load
     *  endpoints. Per-day metrics live on a separate analytics surface. */
    views: Type.Number(),
    submissions: Type.Number(),
    createdByUserId: Nullable(ApId),
})
export type SignupForm = Static<typeof SignupForm>

// ─── Request shapes ────────────────────────────────────────────────

export const CreateSignupFormRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    config: SignupFormConfig,
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateSignupFormRequest = Static<typeof CreateSignupFormRequest>

export const UpdateSignupFormRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    config: Type.Optional(SignupFormConfig),
    enabled: Type.Optional(Type.Boolean()),
})
export type UpdateSignupFormRequest = Static<typeof UpdateSignupFormRequest>

/** Public submission payload — keyed by field.key. Values are coerced
 *  to string server-side; checkbox sends 'true'/'false'. */
export const SubmitSignupFormRequest = Type.Object({
    values: Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()])),
    /** Optional source attribution captured from the embed script
     *  (document.referrer + window.location.href truncated). */
    referrer: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    pageUrl: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
})
export type SubmitSignupFormRequest = Static<typeof SubmitSignupFormRequest>

export const SubmitSignupFormResponse = Type.Object({
    ok: Type.Boolean(),
    /** Echoed back to the embed so it can render the operator-defined
     *  success message without an extra round-trip. */
    successMessage: Type.String(),
})
export type SubmitSignupFormResponse = Static<typeof SubmitSignupFormResponse>
