import { describe, expect, it } from 'vitest'

import { consentPageCsp, consentTokensMatch, renderConsentPage } from '../../../../src/app/mcp-oauth/consent-page'

describe('consent page', () => {
    const base = {
        clientName: 'Claude',
        redirectUri: 'https://claude.ai/api/mcp/auth_callback',
        isDynamicClient: true,
        consentToken: 'tok_123',
        accountEmail: 'user@example.com',
    }

    it('shows the client name and only the redirect host', () => {
        const html = renderConsentPage(base)
        expect(html).toContain('<strong>Claude</strong>')
        expect(html).toContain('claude.ai')
        expect(html).not.toContain('/api/mcp/auth_callback')
        expect(html).toContain('name="consent" value="tok_123"')
        expect(html).toContain('method="post"')
    })

    it('escapes an attacker-chosen client name', () => {
        const html = renderConsentPage({ ...base, clientName: '<img src=x onerror=alert(1)>"' })
        expect(html).not.toContain('<img src=x')
        expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;&quot;')
    })

    it('warns for self-registered clients only', () => {
        expect(renderConsentPage(base)).toContain('registered itself')
        expect(renderConsentPage({ ...base, isDynamicClient: false })).not.toContain('registered itself')
    })

    it('has no script and a CSP that forbids framing and scripts', () => {
        expect(renderConsentPage(base)).not.toMatch(/<script/i)
        const csp = consentPageCsp(base.redirectUri)
        expect(csp).toContain("default-src 'none'")
        expect(csp).toContain("frame-ancestors 'none'")
        expect(csp).toContain("form-action 'self' https://claude.ai")
    })

    it('requires the form and cookie tokens to match', () => {
        expect(consentTokensMatch('abc', 'abc')).toBe(true)
        expect(consentTokensMatch('abc', 'abd')).toBe(false)
        expect(consentTokensMatch('abc', undefined)).toBe(false)
        expect(consentTokensMatch(undefined, 'abc')).toBe(false)
        expect(consentTokensMatch('', '')).toBe(false)
    })
})
