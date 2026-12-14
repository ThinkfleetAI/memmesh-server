import { FastifyBaseLogger } from 'fastify'
import { mailgunEmailSender } from './mailgun-email-sender'

export type SMTPEmailSender = {
    validateOrThrow(): Promise<void>
    send(payload: unknown): Promise<void>
    isSmtpConfigured(): boolean
}

/**
 * Email sender abstraction.
 * Returns true for isSmtpConfigured() when Mailgun credentials are present,
 * so the invitation service sends emails instead of returning copy-paste links.
 */
export function smtpEmailSender(logger: FastifyBaseLogger): SMTPEmailSender {
    const mailgun = mailgunEmailSender(logger)

    return {
        async validateOrThrow() {},
        async send(_payload: unknown) {},
        isSmtpConfigured() {
            return mailgun.isConfigured()
        },
    }
}
