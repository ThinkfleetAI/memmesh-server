import { describe, it, expect } from 'vitest'
import { extractCodeFromMessage } from '../../../src/app/browser-credential/mfa/mfa-resolver'

describe('extractCodeFromMessage', () => {
    it('extracts a 6-digit code from a Salesforce-style message', () => {
        const sms = 'Your Salesforce verification code is 123456. Reply STOP to opt out.'
        expect(extractCodeFromMessage(sms)).toBe('123456')
    })

    it('extracts the longest digit sequence when multiple are present', () => {
        const sms = 'Hi user 42, your code is 9876543'
        expect(extractCodeFromMessage(sms)).toBe('9876543')
    })

    it('handles a 4-digit code', () => {
        expect(extractCodeFromMessage('Code: 4242')).toBe('4242')
    })

    it('returns null when no digit sequence of 4-8 chars is found', () => {
        expect(extractCodeFromMessage('No code here, just text and 12 (too short)')).toBe(null)
    })

    it('returns null on empty input', () => {
        expect(extractCodeFromMessage('')).toBe(null)
    })

    it('ignores 9+ digit sequences (likely phone numbers)', () => {
        // 4155551234 is 10 digits — too long; 5551 is 4 digits
        expect(extractCodeFromMessage('Call 4155551234 or use code 5551')).toBe('5551')
    })

    it('handles email-style verification message', () => {
        const email = `Hi user,

Your one-time verification code for Acme is:

  87654321

This code will expire in 5 minutes.`
        expect(extractCodeFromMessage(email)).toBe('87654321')
    })
})
