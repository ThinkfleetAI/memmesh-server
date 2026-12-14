import { describe, it, expect } from 'vitest'
import { SecretType } from '@activepieces/shared'
import { secretValueToConnectorSecret } from '../../../src/app/secret/secret-provider'

describe('secretValueToConnectorSecret — value shape → ConnectorSecret', () => {
    it('api_key (accepts apiKey/key/token aliases)', () => {
        expect(secretValueToConnectorSecret(SecretType.API_KEY, { apiKey: 'k' })).toEqual({ apiKey: 'k' })
        expect(secretValueToConnectorSecret(SecretType.API_KEY, { key: 'k2' })).toEqual({ apiKey: 'k2' })
        expect(secretValueToConnectorSecret(SecretType.API_KEY, { token: 'k3' })).toEqual({ apiKey: 'k3' })
    })
    it('bearer_token', () => {
        expect(secretValueToConnectorSecret(SecretType.BEARER_TOKEN, { bearerToken: 't' })).toEqual({ bearerToken: 't' })
        expect(secretValueToConnectorSecret(SecretType.BEARER_TOKEN, { token: 't2' })).toEqual({ bearerToken: 't2' })
    })
    it('basic_auth', () => {
        expect(secretValueToConnectorSecret(SecretType.BASIC_AUTH, { username: 'u', password: 'p' })).toEqual({ username: 'u', password: 'p' })
    })
    it('oauth2 (accepts accessToken/access_token)', () => {
        expect(secretValueToConnectorSecret(SecretType.OAUTH2, { accessToken: 'a' })).toEqual({ accessToken: 'a' })
        expect(secretValueToConnectorSecret(SecretType.OAUTH2, { access_token: 'a2' })).toEqual({ accessToken: 'a2' })
    })
})
