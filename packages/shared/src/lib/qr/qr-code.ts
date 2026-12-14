import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * QR primitive — operator generates a QR code that either redirects
 * to a target URL OR collects lead details on a hosted form. Every
 * scan / form-submit increments scanCount.
 */

export enum QrCodeMode {
    /** Scan → 302 to targetUrl. Pure attribution counter. */
    REDIRECT = 'redirect',
    /** Scan → hosted lead-capture form → POST creates a Customer →
     *  302 to targetUrl as the thank-you page. */
    CAPTURE = 'capture',
    /** Scan → 302 to one of the operator's branded landing pages,
     *  carrying a `?qr=<slug>` attribution param. The landing page can
     *  combine arbitrary blocks — most useful with a PromoClaim block
     *  that gates a discount-code reveal behind phone + SMS verification. */
    LANDING_PAGE = 'landing_page',
}

export const QrCaptureFields = Type.Object({
    name: Type.Boolean({ default: true }),
    phone: Type.Boolean({ default: true }),
    email: Type.Boolean({ default: true }),
    address: Type.Boolean({ default: false }),
    notes: Type.Boolean({ default: false }),
    smsConsent: Type.Boolean({ default: true }),
})
export type QrCaptureFields = Static<typeof QrCaptureFields>

export const QrCode = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    slug: Type.String(),
    name: Type.String(),
    /** For mode=redirect: where to send scans. For mode=capture: thank-
     *  you page after form submit (optional — defaults to a built-in
     *  success message). */
    targetUrl: Nullable(Type.String()),
    description: Nullable(Type.String()),
    scanCount: Type.Number(),
    lastScannedAt: Nullable(Type.String()),
    enabled: Type.Boolean(),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    mode: Type.Enum(QrCodeMode),
    captureFields: Nullable(QrCaptureFields),
    captureHeading: Nullable(Type.String()),
    captureSubheading: Nullable(Type.String()),
    captureCtaLabel: Nullable(Type.String()),
    captureSuccessMessage: Nullable(Type.String()),
    /** When mode=landing_page: the LandingPage to redirect scans to.
     *  The page can host any block kind; the typical use is a PromoClaim
     *  block which gates a discount code behind phone + SMS verification. */
    landingPageId: Nullable(ApId),
    /** Optional URL of a logo to overlay in the center of the QR code.
     *  The renderer uses QR error-correction level H (~30% redundancy)
     *  and a small white pad so the overlay doesn't break scan
     *  reliability. Null = no overlay; empty string = no overlay. */
    centerLogoUrl: Nullable(Type.String()),
    /** Coverage of the center logo as a percentage of the QR width
     *  (10–28). Defaults to 22% in the renderer when null. Capped low
     *  enough that error-correction-H survives the masked cells. */
    centerLogoCoverage: Nullable(Type.Number({ minimum: 10, maximum: 28 })),
})
export type QrCode = Static<typeof QrCode>

export const CreateQrCodeRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    /** Required when mode=redirect; optional thank-you URL when mode=capture. */
    targetUrl: Type.Optional(Type.String()),
    slug: Type.Optional(Type.String({ minLength: 3, maxLength: 64, pattern: '^[a-zA-Z0-9_-]+$' })),
    description: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    mode: Type.Optional(Type.Enum(QrCodeMode)),
    captureFields: Type.Optional(QrCaptureFields),
    captureHeading: Type.Optional(Type.String()),
    captureSubheading: Type.Optional(Type.String()),
    captureCtaLabel: Type.Optional(Type.String({ maxLength: 100 })),
    captureSuccessMessage: Type.Optional(Type.String()),
    /** Required when mode=landing_page. */
    landingPageId: Type.Optional(ApId),
    centerLogoUrl: Type.Optional(Type.String()),
    centerLogoCoverage: Type.Optional(Type.Number({ minimum: 10, maximum: 28 })),
})
export type CreateQrCodeRequest = Static<typeof CreateQrCodeRequest>

export const UpdateQrCodeRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    targetUrl: Type.Optional(Nullable(Type.String())),
    description: Type.Optional(Nullable(Type.String())),
    enabled: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    mode: Type.Optional(Type.Enum(QrCodeMode)),
    captureFields: Type.Optional(QrCaptureFields),
    captureHeading: Type.Optional(Nullable(Type.String())),
    captureSubheading: Type.Optional(Nullable(Type.String())),
    captureCtaLabel: Type.Optional(Nullable(Type.String({ maxLength: 100 }))),
    captureSuccessMessage: Type.Optional(Nullable(Type.String())),
    landingPageId: Type.Optional(Nullable(ApId)),
    centerLogoUrl: Type.Optional(Nullable(Type.String())),
    centerLogoCoverage: Type.Optional(Nullable(Type.Number({ minimum: 10, maximum: 28 }))),
})
export type UpdateQrCodeRequest = Static<typeof UpdateQrCodeRequest>

/** Public form-submit body — what the customer types in the hosted form. */
export const QrCaptureSubmitRequest = Type.Object({
    name: Type.Optional(Type.String({ maxLength: 255 })),
    phone: Type.Optional(Type.String({ maxLength: 32 })),
    email: Type.Optional(Type.String({ maxLength: 320 })),
    address: Type.Optional(Type.String({ maxLength: 500 })),
    notes: Type.Optional(Type.String({ maxLength: 2000 })),
    smsConsent: Type.Optional(Type.Boolean()),
})
export type QrCaptureSubmitRequest = Static<typeof QrCaptureSubmitRequest>
