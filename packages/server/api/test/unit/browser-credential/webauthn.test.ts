import { describe, it, expect } from 'vitest'
import { generateWebAuthnCredential } from '../../../src/app/browser-credential/mfa/webauthn'

describe('generateWebAuthnCredential', () => {
    it('produces a credential with all required fields', () => {
        const cred = generateWebAuthnCredential('example.com')
        expect(cred.rpId).toBe('example.com')
        expect(cred.keyId).toBeDefined()
        expect(cred.privateKeyPem).toBeDefined()
    })

    it('produces base64url-format key ID', () => {
        const cred = generateWebAuthnCredential('example.com')
        expect(cred.keyId).toMatch(/^[A-Za-z0-9_-]+$/)
        expect(cred.keyId.length).toBeGreaterThan(16)
    })

    it('produces a PEM-encoded EC private key', () => {
        const cred = generateWebAuthnCredential('example.com')
        expect(cred.privateKeyPem).toContain('-----BEGIN PRIVATE KEY-----')
        expect(cred.privateKeyPem).toContain('-----END PRIVATE KEY-----')
    })

    it('produces unique credentials each call', () => {
        const a = generateWebAuthnCredential('example.com')
        const b = generateWebAuthnCredential('example.com')
        expect(a.keyId).not.toBe(b.keyId)
        expect(a.privateKeyPem).not.toBe(b.privateKeyPem)
    })

    it('credential JSON-round-trips for storage', () => {
        const cred = generateWebAuthnCredential('example.com')
        const stored = JSON.stringify(cred)
        const restored = JSON.parse(stored)
        expect(restored).toEqual(cred)
    })
})
