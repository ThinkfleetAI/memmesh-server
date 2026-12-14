import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { randomBytes } from 'crypto'
import { EnvKmsProvider } from '../../../src/app/browser-credential/encryption/kms/env-provider'
import { initializeKmsProvider, setActiveKmsProvider } from '../../../src/app/browser-credential/encryption/kms'
import { wrapDek, unwrapDek, generateKey } from '../../../src/app/browser-credential/encryption/envelope'
import type { KmsProvider } from '../../../src/app/browser-credential/encryption/kms/types'
import type { RawKey } from '../../../src/app/browser-credential/encryption/envelope'

describe('EnvKmsProvider', () => {
    const orig = process.env.AP_BROWSER_VAULT_MASTER_KEY

    beforeEach(() => {
        process.env.AP_BROWSER_VAULT_MASTER_KEY = randomBytes(32).toString('base64')
    })

    afterAll(() => {
        if (orig === undefined) delete process.env.AP_BROWSER_VAULT_MASTER_KEY
        else process.env.AP_BROWSER_VAULT_MASTER_KEY = orig
    })

    it('round-trips a key via wrap/unwrap', async () => {
        const provider = new EnvKmsProvider()
        const dek = randomBytes(32)
        const wrapped = await provider.wrap(dek)
        const unwrapped = await provider.unwrap(wrapped)
        expect(unwrapped.equals(dek)).toBe(true)
    })

    it('healthCheck reports ok with a configured master key', async () => {
        const provider = new EnvKmsProvider()
        const r = await provider.healthCheck()
        expect(r.ok).toBe(true)
    })

    it('healthCheck reports failure without master key', async () => {
        delete process.env.AP_BROWSER_VAULT_MASTER_KEY
        const provider = new EnvKmsProvider()
        const r = await provider.healthCheck()
        expect(r.ok).toBe(false)
        expect(r.error).toMatch(/AP_BROWSER_VAULT_MASTER_KEY/)
    })

    it('different keys produce different ciphertexts', async () => {
        const provider = new EnvKmsProvider()
        const a = randomBytes(32)
        const b = randomBytes(32)
        const wa = await provider.wrap(a)
        const wb = await provider.wrap(b)
        expect(wa).not.toBe(wb)
    })
})

describe('KMS registry integration with envelope.wrapDek/unwrapDek', () => {
    const orig = process.env.AP_BROWSER_VAULT_MASTER_KEY

    beforeEach(() => {
        process.env.AP_BROWSER_VAULT_MASTER_KEY = randomBytes(32).toString('base64')
    })

    afterAll(() => {
        if (orig === undefined) delete process.env.AP_BROWSER_VAULT_MASTER_KEY
        else process.env.AP_BROWSER_VAULT_MASTER_KEY = orig
    })

    it('env provider does NOT install KMS wrap/unwrap (uses local AES path)', async () => {
        // The env provider relies on envelope's local AES — initializeKmsProvider
        // doesn't override wrapDek/unwrapDek for the env case.
        initializeKmsProvider()
        const dek = generateKey()
        const wrapped = await wrapDek(dek)
        const unwrapped = await unwrapDek(wrapped)
        expect(unwrapped.equals(dek)).toBe(true)
    })

    it('a custom KMS provider overrides wrap/unwrap end-to-end', async () => {
        // Build a fake KMS that XORs with a fixed key — easy to verify
        const fakeKey = randomBytes(32)
        const fake: KmsProvider = {
            name: 'fake',
            kekUri: 'kms://fake/x',
            async wrap(dek: RawKey) {
                const out = Buffer.alloc(dek.length)
                for (let i = 0; i < dek.length; i++) out[i] = dek[i] ^ fakeKey[i % fakeKey.length]
                return 'fake:' + out.toString('base64')
            },
            async unwrap(wrapped: string) {
                const inBuf = Buffer.from(wrapped.replace('fake:', ''), 'base64')
                const out = Buffer.alloc(inBuf.length)
                for (let i = 0; i < inBuf.length; i++) out[i] = inBuf[i] ^ fakeKey[i % fakeKey.length]
                return out
            },
            async healthCheck() { return { ok: true, ms: 0 } },
        }
        setActiveKmsProvider(fake)
        const dek = generateKey()
        const wrapped = await wrapDek(dek)
        expect(wrapped.startsWith('fake:')).toBe(true)
        const unwrapped = await unwrapDek(wrapped)
        expect(unwrapped.equals(dek)).toBe(true)
    })
})
