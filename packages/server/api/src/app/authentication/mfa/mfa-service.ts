import * as crypto from 'crypto'
import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userService } from '../../user/user-service'

const TOTP_PERIOD = 30 // seconds
const TOTP_DIGITS = 6
const TOTP_WINDOW = 1 // Allow ±1 period for clock skew

/**
 * MFA/2FA service using TOTP (RFC 6238).
 * Uses Node.js built-in crypto — no external TOTP library needed.
 */
export const mfaService = (log: FastifyBaseLogger) => ({
    /**
     * Generate a new TOTP secret for enrollment.
     * Returns the base32-encoded secret and a provisioning URI for authenticator apps.
     */
    async enroll(params: { userId: string; issuer?: string }): Promise<{
        secret: string
        provisioningUri: string
    }> {
        const user = await userService.getOneOrFail({ id: params.userId })

        // Check if already enrolled
        if ((user as any).mfaEnabled) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'MFA is already enabled for this user' },
            })
        }

        // Generate 20-byte random secret
        const secretBuffer = crypto.randomBytes(20)
        const secret = base32Encode(secretBuffer)

        // Save secret to user (not yet enabled — must verify first)
        await userService.update({
            id: params.userId,
            mfaSecret: secret,
        } as any)

        const issuer = params.issuer ?? 'ThinkFleet'
        const accountName = params.userId
        const provisioningUri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD}`

        log.info({ userId: params.userId }, '[mfa] TOTP enrollment initiated')

        return { secret, provisioningUri }
    },

    /**
     * Verify a TOTP code and enable MFA if this is the first verification (enrollment).
     */
    async verify(params: { userId: string; code: string }): Promise<{ valid: boolean }> {
        const user = await userService.getOneOrFail({ id: params.userId })
        const secret = (user as any).mfaSecret as string | undefined

        if (isNil(secret)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'MFA not enrolled. Call enroll first.' },
            })
        }

        const valid = verifyTotp(secret, params.code)

        if (valid && !(user as any).mfaEnabled) {
            // First successful verification — enable MFA
            await userService.update({
                id: params.userId,
                mfaEnabled: true,
            } as any)
            log.info({ userId: params.userId }, '[mfa] MFA enabled after first verification')
        }

        return { valid }
    },

    /**
     * Check if MFA is required for a user (called during sign-in).
     */
    async isRequired(params: { userId: string }): Promise<boolean> {
        const user = await userService.getOneOrFail({ id: params.userId })
        return (user as any).mfaEnabled === true
    },

    /**
     * Disable MFA for a user (admin action or self-service with valid code).
     */
    async disable(params: { userId: string }): Promise<void> {
        await userService.update({
            id: params.userId,
            mfaEnabled: false,
            mfaSecret: null,
        } as any)
        log.info({ userId: params.userId }, '[mfa] MFA disabled')
    },
})

/**
 * Generate TOTP code for a given time step.
 */
function generateTotp(secret: string, timeStep: number): string {
    const secretBuffer = base32Decode(secret)
    const timeBuffer = Buffer.alloc(8)
    timeBuffer.writeUInt32BE(0, 0)
    timeBuffer.writeUInt32BE(timeStep, 4)

    const hmac = crypto.createHmac('sha1', secretBuffer)
    hmac.update(timeBuffer)
    const hash = hmac.digest()

    const offset = hash[hash.length - 1] & 0x0f
    const code =
        ((hash[offset] & 0x7f) << 24) |
        ((hash[offset + 1] & 0xff) << 16) |
        ((hash[offset + 2] & 0xff) << 8) |
        (hash[offset + 3] & 0xff)

    return (code % 10 ** TOTP_DIGITS).toString().padStart(TOTP_DIGITS, '0')
}

/**
 * Verify TOTP code with time window tolerance.
 */
function verifyTotp(secret: string, code: string): boolean {
    const now = Math.floor(Date.now() / 1000)
    const currentStep = Math.floor(now / TOTP_PERIOD)

    for (let i = -TOTP_WINDOW; i <= TOTP_WINDOW; i++) {
        if (generateTotp(secret, currentStep + i) === code) {
            return true
        }
    }
    return false
}

// Base32 encoding/decoding (RFC 4648)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Encode(buffer: Buffer): string {
    let bits = 0
    let value = 0
    let output = ''
    for (let i = 0; i < buffer.length; i++) {
        value = (value << 8) | buffer[i]
        bits += 8
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 0x1f]
            bits -= 5
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f]
    }
    return output
}

function base32Decode(encoded: string): Buffer {
    const cleaned = encoded.replace(/=+$/, '').toUpperCase()
    let bits = 0
    let value = 0
    const output: number[] = []
    for (const char of cleaned) {
        const idx = BASE32_ALPHABET.indexOf(char)
        if (idx === -1) continue
        value = (value << 5) | idx
        bits += 5
        if (bits >= 8) {
            output.push((value >>> (bits - 8)) & 0xff)
            bits -= 8
        }
    }
    return Buffer.from(output)
}
