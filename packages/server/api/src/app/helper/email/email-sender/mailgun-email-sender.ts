import { AppSystemProp } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import axios from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../../system/system'

type MailgunSendParams = {
    to: string
    subject: string
    html: string
}

function getMailgunBaseUrl(region: string | undefined): string {
    if (region?.toLowerCase() === 'eu') {
        return 'https://api.eu.mailgun.net'
    }
    return 'https://api.mailgun.net'
}

export function mailgunEmailSender(log: FastifyBaseLogger) {
    const apiKey = system.get(AppSystemProp.MAILGUN_API_KEY)
    const domain = system.get(AppSystemProp.MAILGUN_DOMAIN)
    const region = system.get(AppSystemProp.MAILGUN_REGION)
    const senderEmail = system.get(AppSystemProp.MAILGUN_SENDER_EMAIL) ?? `noreply@${domain}`
    const senderName = system.get(AppSystemProp.MAILGUN_SENDER_NAME) ?? 'Thinkfleet'
    const from = `${senderName} <${senderEmail}>`

    return {
        isConfigured(): boolean {
            return !isNil(apiKey) && !isNil(domain)
        },

        async send({ to, subject, html }: MailgunSendParams): Promise<void> {
            if (!this.isConfigured()) {
                log.warn('[mailgunEmailSender] Mailgun not configured, skipping email send')
                return
            }

            const params = new URLSearchParams()
            params.append('from', from)
            params.append('to', to)
            params.append('subject', subject)
            params.append('html', html)

            const baseUrl = getMailgunBaseUrl(region)

            try {
                await axios.post(
                    `${baseUrl}/v3/${domain}/messages`,
                    params.toString(),
                    {
                        auth: {
                            username: 'api',
                            password: apiKey!,
                        },
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded',
                        },
                        timeout: 10000,
                    },
                )
                log.info({ to, subject }, '[mailgunEmailSender] Email sent successfully')
            }
            catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error)
                log.error({ to, subject, error: message }, '[mailgunEmailSender] Failed to send email')
                throw error
            }
        },
    }
}
