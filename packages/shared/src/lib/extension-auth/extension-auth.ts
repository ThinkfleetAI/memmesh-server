import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Extension device-code auth.
 *
 * Flow (matches Stripe CLI / GitHub CLI / Apple TV):
 *   1. Extension calls POST /extensions/start-link → server creates a
 *      pending link_session row, returns userCode (6 digits, shown to
 *      the operator) + linkSessionId (private, used by extension to
 *      poll).
 *   2. Extension shows the userCode + URL (internal-app.thinkfleet.ai/
 *      extensions/link?code=ABC123) to the operator.
 *   3. Operator opens that URL in a signed-in browser tab. The page
 *      shows their projects with a "Link this device" button.
 *   4. POST /extensions/confirm with the userCode + the projectId(s)
 *      the operator chose. Server flips the link_session to
 *      'confirmed' and mints a long-lived extension token.
 *   5. Extension's poll loop sees status='confirmed', grabs the token,
 *      stores it in chrome.storage.local. Polling stops.
 *
 * Security:
 *   - userCode is 6 digits (one of ~1M codes) but only valid for 10
 *     min and rate-limited to 5 attempts per IP per minute. Brute-force
 *     window is small enough to not matter.
 *   - linkSessionId is a 21-char ApId — unguessable, used by extension.
 *   - Token is a separate 64+ char value rotated on every device-link.
 *   - Tokens are scoped per-device (deviceFingerprint stored on the
 *     link session at confirm time).
 */

export enum ExtensionLinkSessionStatus {
    /** Created — waiting for operator to confirm in browser. */
    PENDING = 'pending',
    /** Operator confirmed — token minted, extension can fetch it. */
    CONFIRMED = 'confirmed',
    /** Operator denied / closed the link page. */
    DENIED = 'denied',
    /** TTL elapsed without confirmation. */
    EXPIRED = 'expired',
    /** Extension already fetched the token — link session is consumed. */
    CONSUMED = 'consumed',
}

export const ExtensionLinkSession = Type.Object({
    ...BaseModelSchema,
    /** Operator-facing 6-digit code. Shown by the extension popup
     *  and entered/confirmed in the browser. */
    userCode: Type.String(),
    /** What the operator sees on confirm page; helps disambiguate
     *  multiple pending links from the same operator. */
    deviceLabel: Type.String(),
    status: Type.Enum(ExtensionLinkSessionStatus),
    /** Set on confirmation. Null while pending. */
    userId: Nullable(ApId),
    /** Set on confirmation. The single projectId the operator linked
     *  the extension to. (Multi-project access can ride later via
     *  scope_projects[] but v1 is one-project-per-device.) */
    projectId: Nullable(ApId),
    platformId: Nullable(ApId),
    /** Long-lived extension token. Set on confirm; cleared once the
     *  extension has fetched it via poll (status flips to CONSUMED). */
    extensionToken: Nullable(Type.String()),
    /** When the operator confirmed. Null while pending. */
    confirmedAt: Nullable(Type.String()),
    /** TTL — sessions older than 10 min are EXPIRED. */
    expiresAt: Type.String(),
    /** Operator IP at start — used for rate-limit + audit. */
    ip: Nullable(Type.String()),
    /** Extension version + browser hint, supplied at start. */
    userAgent: Nullable(Type.String()),
})
export type ExtensionLinkSession = Static<typeof ExtensionLinkSession>

// ─── Request / response shapes ──────────────────────────────────────

export const StartExtensionLinkRequest = Type.Object({
    /** Free-form device label shown on the confirm page so the operator
     *  can tell devices apart ("Bob's MacBook · Chrome"). */
    deviceLabel: Type.String({ minLength: 1, maxLength: 100 }),
    /** Optional UA hint — extension popup can pass navigator.userAgent. */
    userAgent: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
})
export type StartExtensionLinkRequest = Static<typeof StartExtensionLinkRequest>

export const StartExtensionLinkResponse = Type.Object({
    /** 6-digit code shown to the operator. */
    userCode: Type.String(),
    /** Where to direct the operator (internal-app web app URL). */
    confirmUrl: Type.String(),
    /** Used by the extension to poll. Treat as bearer-equivalent until
     *  the link is consumed. */
    linkSessionId: ApId,
    /** ISO datetime — extension stops polling after this. */
    expiresAt: Type.String(),
})
export type StartExtensionLinkResponse = Static<typeof StartExtensionLinkResponse>

export const PollExtensionLinkResponse = Type.Object({
    status: Type.Enum(ExtensionLinkSessionStatus),
    /** Populated only when status=CONFIRMED. Once the extension has
     *  fetched it, the server flips the session to CONSUMED so the
     *  token can't be re-fetched. */
    extensionToken: Nullable(Type.String()),
    /** Populated when status=CONFIRMED — extension stores it for the
     *  project picker. */
    projectId: Nullable(ApId),
    platformId: Nullable(ApId),
    /** Populated when status=CONFIRMED — operator-friendly display
     *  name shown in the popup ("Capturing to: <projectLabel>"). */
    projectLabel: Nullable(Type.String()),
})
export type PollExtensionLinkResponse = Static<typeof PollExtensionLinkResponse>

/**
 * Operator-side confirm — called from the web app's confirmation page
 * with the operator's USER session (cookie auth). The server pulls the
 * session row by userCode + flips it to CONFIRMED.
 */
export const ConfirmExtensionLinkRequest = Type.Object({
    userCode: Type.String({ minLength: 6, maxLength: 6 }),
    /** Which project the operator wants this device linked to. */
    projectId: ApId,
})
export type ConfirmExtensionLinkRequest = Static<typeof ConfirmExtensionLinkRequest>
