import crypto from 'node:crypto'
import { AppSystemProp } from '@activepieces/server-shared'
import { ActivepiecesError, ErrorCode, isNil, PlatformPlanLimits } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../../helper/system/system'
import { floByteBillingService } from './billing.service'

/**
 * License key format:  base64(JSON_PAYLOAD).HMAC_SIGNATURE
 *
 * JSON payload contains:
 *   - plan limits (features, quotas)
 *   - expiresAt (ISO string or null for perpetual)
 *   - issuedAt (ISO string)
 *
 * The HMAC-SHA256 signature is computed over the base64-encoded payload
 * using the AP_LICENSE_KEY_SECRET environment variable.
 */

export type LicenseKeyPayload = Partial<PlatformPlanLimits> & {
    expiresAt: string | null
    issuedAt: string
}

function getSecret(): string {
    const secret = system.get(AppSystemProp.LICENSE_KEY_SECRET)
    if (isNil(secret) || secret.trim() === '') {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'AP_LICENSE_KEY_SECRET is not configured' },
        })
    }
    return secret
}

function sign(payloadBase64: string): string {
    return crypto.createHmac('sha256', getSecret()).update(payloadBase64).digest('hex')
}

function verify(payloadBase64: string, signature: string): boolean {
    const expected = sign(payloadBase64)
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))
}

export const floByteLicenseKeyService = (log: FastifyBaseLogger) => ({
    generate(params: {
        expiresAt?: string | null
        limits?: Partial<PlatformPlanLimits>
    }): string {
        const payload: LicenseKeyPayload = {
            ...params.limits,
            expiresAt: params.expiresAt ?? null,
            issuedAt: new Date().toISOString(),
        }
        const payloadBase64 = Buffer.from(JSON.stringify(payload)).toString('base64url')
        const signature = sign(payloadBase64)
        return `${payloadBase64}.${signature}`
    },

    parse(licenseKey: string): LicenseKeyPayload {
        const parts = licenseKey.split('.')
        if (parts.length !== 2) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Invalid license key format' },
            })
        }
        const [payloadBase64, signature] = parts

        if (!verify(payloadBase64, signature)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Invalid license key signature' },
            })
        }

        const payload: LicenseKeyPayload = JSON.parse(
            Buffer.from(payloadBase64, 'base64url').toString('utf-8'),
        )

        if (!isNil(payload.expiresAt) && new Date(payload.expiresAt) < new Date()) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'License key has expired' },
            })
        }

        return payload
    },

    async activate(platformId: string, licenseKey: string): Promise<void> {
        const payload = this.parse(licenseKey)
        log.info({ platformId, expiresAt: payload.expiresAt }, 'Activating license key')

        const { expiresAt, issuedAt: _issuedAt, ...limits } = payload

        await floByteBillingService(log).update({
            platformId,
            ...limits,
            licenseKey,
            licenseExpiresAt: expiresAt ?? undefined,
        } as Parameters<ReturnType<typeof floByteBillingService>['update']>[0])
    },
})
