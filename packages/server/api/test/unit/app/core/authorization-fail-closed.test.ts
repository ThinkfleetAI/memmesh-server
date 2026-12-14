import { RouteKind } from '@activepieces/server-shared'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/app/authentication/ip-allowlist-middleware', () => ({ ipAllowlistMiddleware: async () => undefined }))

import { convertToSecurityAccessRequest, MissingRouteSecurityError } from '../../../../src/app/core/security/v2/authz/authorization-middleware'

function fakeRequest(config: Record<string, unknown>) {
    return {
        method: 'GET',
        routeOptions: { url: '/v1/whatever', config: { url: '/v1/whatever', ...config } },
        principal: { id: 'p', type: 'UNKNOWN' },
        log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
    } as never
}

describe('authorization fails closed', () => {
    it('rejects a route with no security config instead of treating it as public', async () => {
        await expect(convertToSecurityAccessRequest(fakeRequest({}))).rejects.toBeInstanceOf(MissingRouteSecurityError)
    })

    it('the rejection is a 500', () => {
        expect(new MissingRouteSecurityError().statusCode).toBe(500)
    })

    it('still honours an explicit public marker', async () => {
        await expect(convertToSecurityAccessRequest(fakeRequest({ security: { kind: RouteKind.PUBLIC } })))
            .resolves.toEqual({ kind: RouteKind.PUBLIC })
    })
})
