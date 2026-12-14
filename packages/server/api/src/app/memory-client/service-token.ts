// Signed service token for calls from memory-api to the memory engine
// (memory-retrieve / memory-predict gRPC).
//
// WHY: the gRPC channel is plaintext inside the cluster and the tenant used
// to travel ONLY as `x-platform-id` / `x-user-id` / `x-project-id` metadata.
// Anything that can open a TCP connection to :50051 could therefore claim to
// be any tenant. This token binds the tenant claims to a shared secret that
// only memory-api and the engine hold, so the engine can reject requests it
// did not get from us, and requests whose tenant headers were tampered with.
//
// FORMAT: a compact JWS (JWT), HS256, sent as gRPC metadata
// `x-memory-service-token`. Claims:
//
//   iss  "memory-api"            (constant)
//   aud  "memory-engine"         (constant)
//   iat  issued-at, seconds
//   exp  iat + 60 seconds
//   jti  random id (for optional replay caches / log correlation)
//   pid  platform id             (== x-platform-id)
//   uid  user id, if any         (== x-user-id)
//   prj  project id, if any      (== x-project-id)
//   imp  impersonator id, if any (== x-impersonator-id)
//
// The engine side (thinkfleet-memory-engine) MUST verify — see
// deploy/k8s/README.md "Memory engine service token" for the full contract.
//
// ROLLOUT: when MEMORY_SERVICE_TOKEN_SECRET is unset the client keeps working
// without a token (and logs once), so this can ship before the secret exists
// in the cluster. Set MEMORY_SERVICE_TOKEN_REQUIRED=true to make the client
// refuse to call the engine without one.

import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'

export const MEMORY_SERVICE_TOKEN_METADATA_KEY = 'x-memory-service-token'
export const MEMORY_SERVICE_TOKEN_ISSUER = 'memory-api'
export const MEMORY_SERVICE_TOKEN_AUDIENCE = 'memory-engine'
export const MEMORY_SERVICE_TOKEN_TTL_SECONDS = 60
/** HS256 needs at least a 256-bit key to be meaningful. */
const MIN_SECRET_LENGTH = 32

export type MemoryServiceTokenTenant = {
    platformId: string
    userId?: string
    projectId?: string
    impersonator?: string
}

export type MemoryServiceTokenClaims = {
    iss: string
    aud: string
    iat: number
    exp: number
    jti: string
    pid: string
    uid?: string
    prj?: string
    imp?: string
}

export function signMemoryServiceToken(
    tenant: MemoryServiceTokenTenant,
    secret: string,
    nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
    if (secret.length < MIN_SECRET_LENGTH) {
        throw new Error(`MEMORY_SERVICE_TOKEN_SECRET must be at least ${MIN_SECRET_LENGTH} characters`)
    }
    const claims: MemoryServiceTokenClaims = {
        iss: MEMORY_SERVICE_TOKEN_ISSUER,
        aud: MEMORY_SERVICE_TOKEN_AUDIENCE,
        iat: nowSeconds,
        exp: nowSeconds + MEMORY_SERVICE_TOKEN_TTL_SECONDS,
        jti: randomUUID(),
        pid: tenant.platformId,
        ...(tenant.userId ? { uid: tenant.userId } : {}),
        ...(tenant.projectId ? { prj: tenant.projectId } : {}),
        ...(tenant.impersonator ? { imp: tenant.impersonator } : {}),
    }
    return jwt.sign(claims, secret, { algorithm: 'HS256' })
}

/**
 * Reference verifier. The production verifier lives in the Rust engine; this
 * one exists so the contract is executable in tests and mirrors exactly what
 * the engine must check.
 */
export function verifyMemoryServiceToken(token: string, secret: string): MemoryServiceTokenClaims {
    return jwt.verify(token, secret, {
        algorithms: ['HS256'],
        issuer: MEMORY_SERVICE_TOKEN_ISSUER,
        audience: MEMORY_SERVICE_TOKEN_AUDIENCE,
        clockTolerance: 30,
    }) as MemoryServiceTokenClaims
}

let warnedMissingSecret = false

/**
 * Token for one outbound call, or null when no secret is configured (rollout
 * mode). Throws when MEMORY_SERVICE_TOKEN_REQUIRED=true and the secret is
 * missing, so a misconfigured pod fails loudly instead of sending unsigned
 * tenant headers.
 */
export function memoryServiceTokenFor(
    tenant: MemoryServiceTokenTenant,
    env: NodeJS.ProcessEnv = process.env,
): string | null {
    const secret = env.MEMORY_SERVICE_TOKEN_SECRET
    if (!secret) {
        if (env.MEMORY_SERVICE_TOKEN_REQUIRED === 'true') {
            throw new Error('MEMORY_SERVICE_TOKEN_SECRET is not set but MEMORY_SERVICE_TOKEN_REQUIRED=true')
        }
        if (!warnedMissingSecret) {
            warnedMissingSecret = true
            // eslint-disable-next-line no-console
            console.warn('[memory-client] MEMORY_SERVICE_TOKEN_SECRET is not set; memory engine calls are sent WITHOUT a signed service token')
        }
        return null
    }
    return signMemoryServiceToken(tenant, secret)
}
