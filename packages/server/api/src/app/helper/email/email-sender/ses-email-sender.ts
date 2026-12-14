import { AppSystemProp } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../../system/system'

/**
 * Amazon SES sender.
 *
 * # Why this exists
 *
 * `emailService` had exactly one implementation — Mailgun — and no deployment
 * has ever had Mailgun credentials. Every email the product can send
 * (invitations, activation codes, quotes, invoices, shipping notices) reached
 * `isConfigured() === false`, logged a line, and returned. Nothing was ever
 * delivered, in QA or in production.
 *
 * The `smtp-email-sender` sitting alongside is not a second option: its `send`
 * is an empty function that discards the message, while `isSmtpConfigured()`
 * reports Mailgun's state. A caller checking it is told mail works and gets
 * silence.
 *
 * We run on AWS and send through SES, so this is the sender that matches the
 * infrastructure rather than one that has to be signed up for.
 *
 * # Credentials
 *
 * Deliberately none. The SDK's default provider chain resolves the task role,
 * so on EKS with IRSA an `ses:SendEmail` policy on the service account is the
 * whole configuration and no secret is stored anywhere — the same posture
 * `S3_USE_IRSA` already establishes for object storage. Outside a role
 * environment the chain still finds the ambient credentials, so local runs and
 * CI behave as they do for every other AWS client here.
 *
 * # What "configured" means
 *
 * A verified sender address, and nothing else. Region falls back to the
 * ambient `AWS_REGION` the pod already carries. Requiring more would make this
 * report unconfigured on a correctly set up cluster, which is the failure mode
 * this file was written to end.
 */

type SesSendParams = {
    to: string
    subject: string
    html: string
}

export function sesEmailSender(log: FastifyBaseLogger) {
    const senderEmail = system.get(AppSystemProp.SES_SENDER_EMAIL)
    const senderName = system.get(AppSystemProp.SES_SENDER_NAME) ?? 'Thinkfleet'
    const region =
        system.get(AppSystemProp.SES_REGION) ?? process.env.AWS_REGION ?? undefined
    // Optional. Named here because reputation metrics and bounce handling hang
    // off it, and adding it later means the earlier sends are unattributed.
    const configurationSet = system.get(AppSystemProp.SES_CONFIGURATION_SET)

    // One client per sender instance rather than per send: the SDK pools
    // connections, and rebuilding it per email throws that away on the path
    // that is already the slowest thing in the request.
    let client: SESv2Client | undefined

    return {
        isConfigured(): boolean {
            return !isNil(senderEmail) && senderEmail.length > 0
        },

        async send({ to, subject, html }: SesSendParams): Promise<void> {
            if (!this.isConfigured()) {
                log.warn('[sesEmailSender] SES not configured, skipping email send')
                return
            }
            client = client ?? new SESv2Client(region ? { region } : {})

            try {
                await client.send(
                    new SendEmailCommand({
                        FromEmailAddress: `${senderName} <${senderEmail}>`,
                        Destination: { ToAddresses: [to] },
                        ...(configurationSet
                            ? { ConfigurationSetName: configurationSet }
                            : {}),
                        Content: {
                            Simple: {
                                Subject: { Data: subject, Charset: 'UTF-8' },
                                Body: { Html: { Data: html, Charset: 'UTF-8' } },
                            },
                        },
                    }),
                )
            }
            catch (error) {
                // Logged with the SES error name because the two failures that
                // actually happen are diagnosable only by name and have
                // completely different fixes: `MessageRejected` on an
                // unverified address (the sandbox — every recipient must be
                // verified until production access is granted), and
                // `AccessDeniedException` when the role lacks ses:SendEmail.
                const name = error instanceof Error ? error.name : 'unknown'
                log.error(
                    { err: error, sesError: name, to },
                    '[sesEmailSender] SES send failed',
                )
                throw error
            }
        },
    }
}
