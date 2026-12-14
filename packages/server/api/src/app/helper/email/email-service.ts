import { UserInvitation } from '@activepieces/shared'
import { WorkerSystemProp } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'
import { mailgunEmailSender } from './email-sender/mailgun-email-sender'
import { sesEmailSender } from './email-sender/ses-email-sender'
import { system } from '../system/system'

type InvitationEmailParams = {
    userInvitation: UserInvitation
    invitationLink: string
}

type ProjectMemberAddedParams = {
    userInvitation: UserInvitation
}

export type OrderTransitionEmailParams = {
    /** Customer email — caller validates upstream. */
    to: string
    /** Customer's display name for the salutation; falls back to "there". */
    customerName: string | null
    /** Operator's brand for subject + body. */
    businessName: string | null
    /** Human-readable order number (e.g. "ORD-1042"). */
    orderNumber: string
    /** Optional carrier + tracking number for SHIPPED emails. Both null
     *  for FULFILLING emails (and for SHIPPED orders the operator
     *  shipped without recording tracking — degrades gracefully). */
    carrier: string | null
    trackingNumber: string | null
    /** Optional pre-computed tracking URL (server already derives from
     *  carrier + number when both are present). Shown as the call-to-action
     *  on SHIPPED emails. */
    trackingUrl: string | null
}

export type EngineActivationCodeParams = {
    /** Address the person typed into `thinkfleet-memory register`. */
    to: string
    /** The one-time activation code. */
    code: string
    /** Hostname of the machine that asked, so the recipient can tell a
     *  request they made from one they did not. Null when unknown. */
    machineLabel: string | null
    /** ISO timestamp the code stops working. */
    expiresAt: string
}

export type InvoiceEmailParams = {
    /** Customer email — caller validates upstream. */
    to: string
    /** Customer's display name for the salutation; falls back to "there". */
    customerName: string | null
    /** Operator's brand for subject + body. */
    businessName: string | null
    /** Human-readable invoice number (e.g. "INV-1042"). */
    invoiceNumber: string
    /** Outstanding balance in cents — equals total at first send; for
     *  partial-payment invoices it's the remaining amount. */
    amountDueCents: number
    currency: string
    /** ISO timestamp of the invoice due-date; rendered human-friendly
     *  in the body. Required at send time per the service. */
    dueDate: string | null
    /** Pre-built public URL — `${FRONTEND_URL}/invoices/pay/${paymentToken}`. */
    paymentUrl: string
}

export type QuoteEmailParams = {
    /** Customer email address. Validated upstream — this method assumes it's a real address. */
    to: string
    /** Customer's display name, used in the salutation. Falls back to "there". */
    customerName: string | null
    /** Operator's project / brand name shown in the body + subject. */
    businessName: string | null
    /** Unique short ID shown to the customer (e.g. "Q-1042"). */
    quoteNumber: string
    /** Optional one-line title from the operator (e.g. "Custom embroidery"). */
    title: string | null
    /** Total in cents + ISO-4217 currency code. */
    totalCents: number
    currency: string
    /** ISO timestamp; emails the human-friendly date. Null = no expiry. */
    validUntil: string | null
    /** Already-built public URL — server has system FRONTEND_URL; caller composes. */
    acceptanceUrl: string
    /** True when the quote has `requiresApproval`. Tells the customer to expect a
     *  proof-approval step after acceptance. */
    requiresProofApproval: boolean
}

const BRAND_COLOR = '#6C5CE7'
const BRAND_NAME = 'Thinkfleet'

function getLogoUrl(): string {
    const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL) ?? 'https://app.thinkfleet.ai'
    return `${frontendUrl}/logo-full.png`
}

function emailWrapper(content: string): string {
    const logoUrl = getLogoUrl()
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background-color:#f4f4f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
          <!-- Logo Header -->
          <tr>
            <td style="padding:32px 40px 0;" align="center">
              <img src="${logoUrl}" alt="${BRAND_NAME}" height="36" style="display:block;height:36px;width:auto;" />
            </td>
          </tr>
          <!-- Content -->
          <tr>
            <td style="padding:24px 40px 32px;">
              ${content}
              <hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0 16px;" />
              <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">
                &copy; ${new Date().getFullYear()} ${BRAND_NAME}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function buildInvitationHtml({ invitationLink, userInvitation }: InvitationEmailParams): string {
    return emailWrapper(`
              <h1 style="margin:0 0 16px;font-size:22px;font-weight:600;color:#18181b;text-align:center;">You've been invited</h1>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#52525b;text-align:center;">
                You've been invited to join ${BRAND_NAME}. Click the button below to accept your invitation and get started.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 auto 24px;" align="center">
                <tr>
                  <td style="background-color:${BRAND_COLOR};border-radius:6px;">
                    <a href="${invitationLink}" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">
                      Accept Invitation
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-size:13px;color:#a1a1aa;text-align:center;">
                Or copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 24px;font-size:13px;color:${BRAND_COLOR};word-break:break-all;text-align:center;">
                ${invitationLink}
              </p>
              <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">
                This invitation was sent to ${userInvitation.email} and expires in 7 days.
                If you didn't expect this, you can safely ignore this email.
              </p>`)
}

function formatPriceForEmail(cents: number, currency: string): string {
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency || 'USD',
            minimumFractionDigits: 2,
        }).format(cents / 100)
    }
    catch {
        return `${(cents / 100).toFixed(2)} ${currency}`
    }
}

function formatDateForEmail(iso: string | null): string | null {
    if (!iso) return null
    try {
        return new Date(iso).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        })
    }
    catch {
        return iso
    }
}

function buildQuoteEmailHtml(params: QuoteEmailParams): string {
    const sender = params.businessName ?? BRAND_NAME
    const greeting = params.customerName?.split(' ')[0] ?? 'there'
    const expires = formatDateForEmail(params.validUntil)
    const total = formatPriceForEmail(params.totalCents, params.currency)
    const titleLine = params.title
        ? `<p style="margin:0 0 12px;font-size:14px;color:#71717a;">${escapeHtml(params.title)}</p>`
        : ''
    const proofLine = params.requiresProofApproval
        ? '<p style="margin:8px 0 0;font-size:13px;color:#a16207;background:#fef3c7;border-radius:6px;padding:8px 12px;"><strong>Heads up:</strong> after accepting, you\'ll be asked to approve the design proof before we start production.</p>'
        : ''
    return emailWrapper(`
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#18181b;">Quote ${escapeHtml(params.quoteNumber)}</h1>
              ${titleLine}
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Hi ${escapeHtml(greeting)},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                ${escapeHtml(sender)} sent you a quote for your review. The total comes to <strong style="color:#18181b;">${total}</strong>${expires ? `, valid until <strong style="color:#18181b;">${expires}</strong>` : ''}.
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#52525b;">
                Click the button below to view the line items and accept or decline.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 auto 16px;" align="center">
                <tr>
                  <td style="background-color:${BRAND_COLOR};border-radius:6px;">
                    <a href="${params.acceptanceUrl}" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">
                      Review &amp; accept
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 4px;font-size:13px;color:#a1a1aa;">
                Or copy this link into your browser:
              </p>
              <p style="margin:0 0 16px;font-size:13px;color:${BRAND_COLOR};word-break:break-all;">
                ${params.acceptanceUrl}
              </p>
              ${proofLine}
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">
                Questions? Just reply to this email.
              </p>`)
}

function buildInvoiceEmailHtml(params: InvoiceEmailParams): string {
    const sender = params.businessName ?? BRAND_NAME
    const greeting = params.customerName?.split(' ')[0] ?? 'there'
    const due = formatPriceForEmail(params.amountDueCents, params.currency)
    const dueDateLine = params.dueDate
        ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">Due by <strong style="color:#18181b;">${formatDateForEmail(params.dueDate)}</strong>.</p>`
        : ''
    return emailWrapper(`
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#18181b;">Invoice ${escapeHtml(params.invoiceNumber)}</h1>
              <p style="margin:0 0 16px;font-size:13px;color:#71717a;">From ${escapeHtml(sender)}</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Hi ${escapeHtml(greeting)},
              </p>
              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#52525b;">
                Your invoice is ready. The amount due is <strong style="color:#18181b;">${due}</strong>.
              </p>
              ${dueDateLine}
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#52525b;">
                Click the button below to view the line items and pay online.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 auto 16px;" align="center">
                <tr>
                  <td style="background-color:${BRAND_COLOR};border-radius:6px;">
                    <a href="${params.paymentUrl}" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">
                      View &amp; pay
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 4px;font-size:13px;color:#a1a1aa;">
                Or copy this link into your browser:
              </p>
              <p style="margin:0 0 16px;font-size:13px;color:${BRAND_COLOR};word-break:break-all;">
                ${params.paymentUrl}
              </p>
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">
                Questions? Just reply to this email.
              </p>`)
}

function buildOrderInProductionHtml(params: OrderTransitionEmailParams): string {
    const sender = params.businessName ?? BRAND_NAME
    const greeting = params.customerName?.split(' ')[0] ?? 'there'
    return emailWrapper(`
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#18181b;">Your order is in production</h1>
              <p style="margin:0 0 16px;font-size:13px;color:#71717a;">Order ${escapeHtml(params.orderNumber)}</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Hi ${escapeHtml(greeting)},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                We've started production on your order. ${escapeHtml(sender)} will email you again with tracking details when it ships.
              </p>
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">
                Questions? Just reply to this email.
              </p>`)
}

function buildOrderShippedHtml(params: OrderTransitionEmailParams): string {
    const sender = params.businessName ?? BRAND_NAME
    const greeting = params.customerName?.split(' ')[0] ?? 'there'
    const carrierLine = params.carrier && params.trackingNumber
        ? `<p style="margin:0 0 8px;font-size:14px;color:#52525b;"><strong>${escapeHtml(params.carrier)}</strong> &middot; ${escapeHtml(params.trackingNumber)}</p>`
        : ''
    const trackingButton = params.trackingUrl
        ? `<table cellpadding="0" cellspacing="0" style="margin:0 auto 16px;" align="center">
                <tr>
                  <td style="background-color:${BRAND_COLOR};border-radius:6px;">
                    <a href="${params.trackingUrl}" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">
                      Track shipment
                    </a>
                  </td>
                </tr>
              </table>`
        : ''
    return emailWrapper(`
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#18181b;">Your order has shipped</h1>
              <p style="margin:0 0 16px;font-size:13px;color:#71717a;">Order ${escapeHtml(params.orderNumber)}</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Hi ${escapeHtml(greeting)},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Good news — your order from ${escapeHtml(sender)} is on its way.
              </p>
              ${carrierLine}
              ${trackingButton}
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">
                Questions? Just reply to this email.
              </p>`)
}

function buildOrderDeliveredHtml(params: OrderTransitionEmailParams): string {
    const sender = params.businessName ?? BRAND_NAME
    const greeting = params.customerName?.split(' ')[0] ?? 'there'
    return emailWrapper(`
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#18181b;">Your order arrived</h1>
              <p style="margin:0 0 16px;font-size:13px;color:#71717a;">Order ${escapeHtml(params.orderNumber)}</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Hi ${escapeHtml(greeting)},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#52525b;">
                Your order from ${escapeHtml(sender)} has been delivered. Thanks for choosing us — we hope you love it.
              </p>
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">
                Something not right? Just reply to this email and we'll make it right.
              </p>`)
}

/** Minimal HTML escape — covers the fields we interpolate (names, titles). */
function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function buildProjectMemberAddedHtml({ userInvitation }: ProjectMemberAddedParams): string {
    const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL) ?? 'https://app.thinkfleet.ai'

    return emailWrapper(`
              <h1 style="margin:0 0 16px;font-size:22px;font-weight:600;color:#18181b;text-align:center;">You've been added to a project</h1>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#52525b;text-align:center;">
                You've been added as a member on ${BRAND_NAME}. Sign in to start collaborating with your team.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 auto 24px;" align="center">
                <tr>
                  <td style="background-color:${BRAND_COLOR};border-radius:6px;">
                    <a href="${frontendUrl}" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">
                      Go to ${BRAND_NAME}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">
                This notification was sent to ${userInvitation.email}.
              </p>`)
}

/**
 * The activation email.
 *
 * The code is shown as text rather than as a link on purpose: it is redeemed
 * in a terminal, and a click-through would land the person in a browser with
 * nothing useful to do. The machine label is included so a code the recipient
 * did not ask for is obviously not theirs — the one meaningful abuse of an
 * unauthenticated registration endpoint is sending a stranger an email, and
 * saying which machine asked is what makes that legible rather than alarming.
 */
function buildEngineActivationCodeHtml(data: EngineActivationCodeParams): string {
    const machine = data.machineLabel
        ? `<p style="color:#666;font-size:14px;">Requested by: <strong>${escapeHtml(data.machineLabel)}</strong>. If that is not your machine, ignore this email — the code is useless without it and expires shortly.</p>`
        : ''
    const expires = new Date(data.expiresAt).toUTCString()
    return emailWrapper(`
        <h1 style="font-size:22px;margin:0 0 16px;">Your activation code</h1>
        <p>Run this in the terminal where you installed ThinkFleet Memory:</p>
        <p style="margin:24px 0;">
          <code style="display:inline-block;background:#f4f4f7;border:1px solid #e0e0e6;border-radius:6px;padding:14px 20px;font-size:20px;letter-spacing:2px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
            thinkfleet-memory activate ${escapeHtml(data.code)}
          </code>
        </p>
        <p style="color:#666;font-size:14px;">The code works once and expires at ${escapeHtml(expires)}.</p>
        ${machine}
        <p style="color:#666;font-size:14px;margin-top:24px;">You do not have to activate. The engine keeps working on your machine with no account and no network — activating is what unlocks the hosted control plane and paid tiers.</p>
    `)
}

export const emailService = (log: FastifyBaseLogger) => {
    // SES first, because that is the infrastructure we actually run on.
    // Mailgun stays as the fallback so a deployment already carrying its
    // credentials is unaffected. Whichever reports `isConfigured()` is the one
    // used, so turning SES on is configuration rather than a code change.
    const ses = sesEmailSender(log)
    const sender = ses.isConfigured() ? ses : mailgunEmailSender(log)

    return {
        isEmailConfigured(): boolean {
            return sender.isConfigured()
        },

        async sendInvitation(data: InvitationEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping invitation email')
                return
            }
            await sender.send({
                to: data.userInvitation.email,
                subject: `You've been invited to join ${BRAND_NAME}`,
                html: buildInvitationHtml(data),
            })
        },

        /**
         * Deliver an engine activation code.
         *
         * No-ops when no mail relay is configured, matching every other
         * method here. Deployments with no relay are expected to set
         * `AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE=true` so the code comes back
         * on the HTTP response instead.
         */
        async sendEngineActivationCode(data: EngineActivationCodeParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping activation code email')
                return
            }
            await sender.send({
                to: data.to,
                subject: `Your ${BRAND_NAME} Memory activation code`,
                html: buildEngineActivationCodeHtml(data),
            })
        },

        async sendProjectMemberAdded(data: ProjectMemberAddedParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping member added email')
                return
            }
            await sender.send({
                to: data.userInvitation.email,
                subject: `You've been added to a project on ${BRAND_NAME}`,
                html: buildProjectMemberAddedHtml(data),
            })
        },

        /**
         * Email a quote to the customer. Subject embeds the quote number
         * and operator's brand so it threads predictably in the customer's
         * inbox. Throws on transport failure — the caller decides whether
         * to surface the error or treat it as a soft fail.
         */
        async sendQuoteToCustomer(data: QuoteEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping quote email')
                return
            }
            const brand = data.businessName ?? BRAND_NAME
            await sender.send({
                to: data.to,
                subject: `Quote ${data.quoteNumber} from ${brand}`,
                html: buildQuoteEmailHtml(data),
            })
        },

        /**
         * Notify the customer their order has entered production. Fired
         * by the order service when the operator transitions an order
         * to FULFILLING. Best-effort — caller swallows errors so a
         * mail-provider blip doesn't fail the status transition.
         */
        /**
         * Email an invoice payment link to the customer. Fires from the
         * invoice controller's send endpoint after the payment token
         * has rotated. Best-effort delivery — controller returns a
         * status enum so the operator knows whether to paste manually.
         */
        async sendInvoiceToCustomer(data: InvoiceEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping invoice email')
                return
            }
            const brand = data.businessName ?? BRAND_NAME
            await sender.send({
                to: data.to,
                subject: `Invoice ${data.invoiceNumber} from ${brand}`,
                html: buildInvoiceEmailHtml(data),
            })
        },

        async sendOrderInProduction(data: OrderTransitionEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping production-notice email')
                return
            }
            const brand = data.businessName ?? BRAND_NAME
            await sender.send({
                to: data.to,
                subject: `${brand} — Your order ${data.orderNumber} is in production`,
                html: buildOrderInProductionHtml(data),
            })
        },

        /**
         * Notify the customer their order has shipped. Includes the
         * tracking link when the operator captured carrier + number;
         * degrades gracefully to a plain "your order has shipped"
         * notice when those are missing.
         */
        async sendOrderShipped(data: OrderTransitionEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping shipped-notice email')
                return
            }
            const brand = data.businessName ?? BRAND_NAME
            await sender.send({
                to: data.to,
                subject: `${brand} — Your order ${data.orderNumber} has shipped`,
                html: buildOrderShippedHtml(data),
            })
        },

        /**
         * Notify the customer their order arrived. Fires when the
         * operator (or a carrier tracking webhook in a future slice)
         * marks the order DELIVERED. Closes the customer-notification
         * trilogy alongside in-production + shipped.
         */
        async sendOrderDelivered(data: OrderTransitionEmailParams): Promise<void> {
            if (!sender.isConfigured()) {
                log.info('[emailService] Email not configured, skipping delivered-notice email')
                return
            }
            const brand = data.businessName ?? BRAND_NAME
            await sender.send({
                to: data.to,
                subject: `${brand} — Your order ${data.orderNumber} arrived`,
                html: buildOrderDeliveredHtml(data),
            })
        },

        async sendIssueCreatedNotification(_data: unknown): Promise<void> {},
        async sendOtp(_data: unknown): Promise<void> {},
        async sendBadgeAwardedEmail(_uid: string, _badge: string): Promise<void> {},
    }
}
