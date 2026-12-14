import { describe, it, expect } from 'vitest'
import {
    generateTotp,
    verifyTotp,
    generateHotp,
    base32Decode,
    generateTotpSecret,
} from '../../../src/app/browser-credential/mfa/totp'

describe('TOTP / HOTP', () => {
    // RFC 6238 Appendix B test vectors (sha1 secret = "12345678901234567890")
    // base32 of "12345678901234567890" = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

    it('matches RFC 6238 vector at T=59 → 94287082 (8 digits sha1)', () => {
        const code = generateTotp(rfcSecret, { nowSec: 59, digits: 8, algorithm: 'sha1' })
        expect(code).toBe('94287082')
    })

    it('matches RFC 6238 vector at T=1111111109 → 07081804 (8 digits sha1)', () => {
        const code = generateTotp(rfcSecret, { nowSec: 1111111109, digits: 8, algorithm: 'sha1' })
        expect(code).toBe('07081804')
    })

    it('matches RFC 6238 vector at T=2000000000 → 69279037 (8 digits sha1)', () => {
        const code = generateTotp(rfcSecret, { nowSec: 2000000000, digits: 8, algorithm: 'sha1' })
        expect(code).toBe('69279037')
    })

    it('produces 6-digit codes by default', () => {
        const code = generateTotp(rfcSecret, { nowSec: 59 })
        expect(code).toHaveLength(6)
        expect(code).toMatch(/^\d{6}$/)
    })

    it('generates the same code within a 30s window', () => {
        // Counter for T=990 is 33; for T=1019 also 33 (range 990-1019)
        const a = generateTotp(rfcSecret, { nowSec: 990 })
        const b = generateTotp(rfcSecret, { nowSec: 1019 })
        expect(a).toBe(b)
    })

    it('generates a different code in the next window', () => {
        const a = generateTotp(rfcSecret, { nowSec: 1019 })
        const b = generateTotp(rfcSecret, { nowSec: 1020 })  // crosses to counter 34
        expect(a).not.toBe(b)
    })
})

describe('verifyTotp', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

    it('accepts the current code', () => {
        const t = 1000
        const code = generateTotp(secret, { nowSec: t })
        expect(verifyTotp(secret, code, { nowSec: t })).toBe(true)
    })

    it('accepts a code from one step ago (clock skew)', () => {
        const code = generateTotp(secret, { nowSec: 970 })
        expect(verifyTotp(secret, code, { nowSec: 1000, window: 1 })).toBe(true)
    })

    it('accepts a code from one step ahead (clock skew)', () => {
        const code = generateTotp(secret, { nowSec: 1030 })
        expect(verifyTotp(secret, code, { nowSec: 1000, window: 1 })).toBe(true)
    })

    it('rejects a code from too long ago', () => {
        const code = generateTotp(secret, { nowSec: 1000 })
        expect(verifyTotp(secret, code, { nowSec: 5000, window: 1 })).toBe(false)
    })

    it('rejects an obviously wrong code', () => {
        expect(verifyTotp(secret, '000000', { nowSec: 1000 })).toBe(false)
    })

    it('rejects a code of wrong length', () => {
        expect(verifyTotp(secret, '12345', { nowSec: 1000 })).toBe(false)
        expect(verifyTotp(secret, '1234567', { nowSec: 1000 })).toBe(false)
    })
})

describe('HOTP', () => {
    // RFC 4226 Appendix D test vectors
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

    it('matches RFC 4226 counter=0 → 755224', () => {
        expect(generateHotp(secret, 0)).toBe('755224')
    })

    it('matches RFC 4226 counter=1 → 287082', () => {
        expect(generateHotp(secret, 1)).toBe('287082')
    })

    it('matches RFC 4226 counter=9 → 520489', () => {
        expect(generateHotp(secret, 9)).toBe('520489')
    })
})

describe('base32Decode', () => {
    it('decodes "MZXW6" to "foo"', () => {
        // (base32 with optional padding stripped — 5 chars × 5 bits = 25 bits = 3 bytes)
        expect(base32Decode('MZXW6').toString()).toBe('foo')
    })

    it('decodes "JBSWY3DPEHPK3PXP" to bytes', () => {
        const bytes = base32Decode('JBSWY3DPEHPK3PXP')
        expect(bytes.length).toBe(10)
    })

    it('tolerates lowercase', () => {
        expect(base32Decode('mzxw6')).toEqual(base32Decode('MZXW6'))
    })

    it('tolerates spaces and dashes', () => {
        expect(base32Decode('MZ XW-6')).toEqual(base32Decode('MZXW6'))
    })

    it('strips invalid characters silently (user-friendly for dashed/spaced secrets)', () => {
        // "ABC0DEF" → strips "0" → decodes "ABCDEF"
        expect(base32Decode('ABC0DEF')).toEqual(base32Decode('ABCDEF'))
    })
})

describe('generateTotpSecret', () => {
    it('produces a base32 string at least 32 chars', () => {
        const secret = generateTotpSecret()
        expect(secret).toMatch(/^[A-Z2-7]+$/)
        expect(secret.length).toBeGreaterThanOrEqual(32)
    })

    it('produces unique secrets', () => {
        expect(generateTotpSecret()).not.toBe(generateTotpSecret())
    })

    it('round-trips: secret can produce a valid code', () => {
        const secret = generateTotpSecret()
        const t = 1000
        const code = generateTotp(secret, { nowSec: t })
        expect(verifyTotp(secret, code, { nowSec: t })).toBe(true)
    })
})
