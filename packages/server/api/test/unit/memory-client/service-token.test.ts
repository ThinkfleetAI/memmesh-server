import jwt from 'jsonwebtoken'
import { describe, expect, it } from 'vitest'

import {
    MEMORY_SERVICE_TOKEN_TTL_SECONDS,
    memoryServiceTokenFor,
    signMemoryServiceToken,
    verifyMemoryServiceToken,
} from '../../../src/app/memory-client/service-token'

const SECRET = 'a'.repeat(64)

describe('memory service token', () => {
    it('round-trips the tenant claims with iss/aud/exp', () => {
        const token = signMemoryServiceToken({ platformId: 'plat1', userId: 'user1', projectId: 'proj1', impersonator: 'admin1' }, SECRET)
        const claims = verifyMemoryServiceToken(token, SECRET)
        expect(claims.pid).toBe('plat1')
        expect(claims.uid).toBe('user1')
        expect(claims.prj).toBe('proj1')
        expect(claims.imp).toBe('admin1')
        expect(claims.iss).toBe('memory-api')
        expect(claims.aud).toBe('memory-engine')
        expect(claims.exp - claims.iat).toBe(MEMORY_SERVICE_TOKEN_TTL_SECONDS)
        expect(claims.jti).toBeTruthy()
    })

    it('omits optional claims that are not set', () => {
        const claims = verifyMemoryServiceToken(signMemoryServiceToken({ platformId: 'plat1' }, SECRET), SECRET)
        expect(claims.uid).toBeUndefined()
        expect(claims.prj).toBeUndefined()
        expect(claims.imp).toBeUndefined()
    })

    it('rejects a token signed with a different secret', () => {
        const token = signMemoryServiceToken({ platformId: 'plat1' }, 'b'.repeat(64))
        expect(() => verifyMemoryServiceToken(token, SECRET)).toThrow()
    })

    it('rejects an expired token', () => {
        const longAgo = Math.floor(Date.now() / 1000) - 3600
        const token = signMemoryServiceToken({ platformId: 'plat1' }, SECRET, longAgo)
        expect(() => verifyMemoryServiceToken(token, SECRET)).toThrow(/expired/)
    })

    it('rejects a tampered tenant claim', () => {
        const token = signMemoryServiceToken({ platformId: 'plat1' }, SECRET)
        const [header, , sig] = token.split('.')
        const forged = Buffer.from(JSON.stringify({ ...jwt.decode(token) as object, pid: 'victim' })).toString('base64url')
        expect(() => verifyMemoryServiceToken(`${header}.${forged}.${sig}`, SECRET)).toThrow()
    })

    it('rejects alg=none', () => {
        const unsigned = jwt.sign({ iss: 'memory-api', aud: 'memory-engine', pid: 'plat1' }, '', { algorithm: 'none' })
        expect(() => verifyMemoryServiceToken(unsigned, SECRET)).toThrow()
    })

    it('refuses a short secret', () => {
        expect(() => signMemoryServiceToken({ platformId: 'plat1' }, 'short')).toThrow()
    })

    it('returns null without a secret, and throws when the token is required', () => {
        expect(memoryServiceTokenFor({ platformId: 'plat1' }, {})).toBeNull()
        expect(() => memoryServiceTokenFor({ platformId: 'plat1' }, { MEMORY_SERVICE_TOKEN_REQUIRED: 'true' })).toThrow()
        expect(memoryServiceTokenFor({ platformId: 'plat1' }, { MEMORY_SERVICE_TOKEN_SECRET: SECRET })).toMatch(/^ey/)
    })
})
