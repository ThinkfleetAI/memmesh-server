import { extractToken } from '../../../../src/app/mcp-services/core/connection-resolver'

describe('extractToken', () => {
    it('extracts OAuth2 access_token', () => {
        const value = { access_token: 'ya29.abc123', refresh_token: 'rt_xyz' }
        expect(extractToken(value)).toBe('ya29.abc123')
    })

    it('extracts secret_text for API key connections', () => {
        const value = { secret_text: 'sk-myapikey123' }
        expect(extractToken(value)).toBe('sk-myapikey123')
    })

    it('extracts api_key field', () => {
        const value = { api_key: 'key_abc123' }
        expect(extractToken(value)).toBe('key_abc123')
    })

    it('prefers access_token over secret_text', () => {
        const value = { access_token: 'oauth_token', secret_text: 'api_key' }
        expect(extractToken(value)).toBe('oauth_token')
    })

    it('prefers secret_text over api_key when no access_token', () => {
        const value = { secret_text: 'secret', api_key: 'key' }
        expect(extractToken(value)).toBe('secret')
    })

    it('returns undefined when no token fields present', () => {
        const value = { some_other_field: 'value' }
        expect(extractToken(value)).toBeUndefined()
    })

    it('returns undefined for empty string values', () => {
        const value = { access_token: '' }
        expect(extractToken(value)).toBeUndefined()
    })

    it('returns undefined for null token values', () => {
        const value = { access_token: null, secret_text: null }
        expect(extractToken(value)).toBeUndefined()
    })

    it('returns undefined for empty object', () => {
        expect(extractToken({})).toBeUndefined()
    })

    it('handles connection value with unrelated fields alongside token', () => {
        const value = {
            access_token: 'token123',
            token_type: 'bearer',
            expires_in: 3600,
            scope: 'email calendar',
        }
        expect(extractToken(value)).toBe('token123')
    })
})
