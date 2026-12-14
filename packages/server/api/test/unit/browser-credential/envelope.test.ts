import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { randomBytes } from 'crypto'
import {
    encryptWithKey,
    decryptWithKey,
    generateKey,
    wrapDek,
    unwrapDek,
    setKekProvider,
    getKek,
} from '../../../src/app/browser-credential/encryption/envelope'

describe('envelope encryption — round trips', () => {
    it('encrypts and decrypts a string with the same key', () => {
        const key = generateKey()
        const ct = encryptWithKey('hello world', key)
        expect(decryptWithKey(ct, key)).toBe('hello world')
    })

    it('produces different ciphertexts for the same plaintext (random nonce)', () => {
        const key = generateKey()
        const a = encryptWithKey('same plaintext', key)
        const b = encryptWithKey('same plaintext', key)
        expect(a).not.toBe(b)
        expect(decryptWithKey(a, key)).toBe(decryptWithKey(b, key))
    })

    it('decryption fails with wrong key', () => {
        const key1 = generateKey()
        const key2 = generateKey()
        const ct = encryptWithKey('secret', key1)
        expect(() => decryptWithKey(ct, key2)).toThrow()
    })

    it('decryption fails on tampered ciphertext (auth tag)', () => {
        const key = generateKey()
        const ct = encryptWithKey('secret', key)
        // Flip a byte in the middle
        const buf = Buffer.from(ct, 'base64')
        buf[15] = buf[15] ^ 0xff
        expect(() => decryptWithKey(buf.toString('base64'), key)).toThrow()
    })

    it('rejects keys of wrong length', () => {
        const badKey = randomBytes(16)  // AES-128 key, not 256
        expect(() => encryptWithKey('x', badKey)).toThrow(/key must be 32 bytes/)
        expect(() => decryptWithKey('aaaa', badKey)).toThrow(/key must be 32 bytes/)
    })

    it('rejects payloads too short to contain nonce + tag', () => {
        const key = generateKey()
        expect(() => decryptWithKey('YWFh', key)).toThrow(/too short/)
    })
})

describe('envelope encryption — DEK wrapping', () => {
    let originalKek: string | undefined

    beforeEach(() => {
        originalKek = process.env.AP_BROWSER_VAULT_MASTER_KEY
        // Set a deterministic dev KEK
        process.env.AP_BROWSER_VAULT_MASTER_KEY = randomBytes(32).toString('base64')
        // Reset provider to default so it picks up the env var
        setKekProvider(async () => {
            const buf = Buffer.from(process.env.AP_BROWSER_VAULT_MASTER_KEY!, 'base64')
            return buf
        })
    })

    afterAll(() => {
        if (originalKek === undefined) delete process.env.AP_BROWSER_VAULT_MASTER_KEY
        else process.env.AP_BROWSER_VAULT_MASTER_KEY = originalKek
    })

    it('wraps a DEK and unwraps it back to the same bytes', async () => {
        const dek = generateKey()
        const wrapped = await wrapDek(dek)
        const unwrapped = await unwrapDek(wrapped)
        expect(unwrapped.equals(dek)).toBe(true)
    })

    it('different DEKs wrap to different ciphertexts', async () => {
        const a = generateKey()
        const b = generateKey()
        const wa = await wrapDek(a)
        const wb = await wrapDek(b)
        expect(wa).not.toBe(wb)
    })

    it('throws when KEK env var is missing and no provider override', async () => {
        delete process.env.AP_BROWSER_VAULT_MASTER_KEY
        // Reset to default provider
        setKekProvider(async () => {
            const env = process.env.AP_BROWSER_VAULT_MASTER_KEY
            if (!env) throw new Error('Browser vault is not configured. Set AP_BROWSER_VAULT_MASTER_KEY (base64 32 bytes) or call setKekProvider() with a KMS-backed implementation.')
            const buf = Buffer.from(env, 'base64')
            if (buf.length !== 32) throw new Error('wrong length')
            return buf
        })
        await expect(getKek()).rejects.toThrow(/not configured/)
    })

    it('custom provider overrides default', async () => {
        const customKey = randomBytes(32)
        setKekProvider(async () => customKey)
        const got = await getKek()
        expect(got.equals(customKey)).toBe(true)
    })
})
