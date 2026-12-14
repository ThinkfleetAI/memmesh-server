import { ActivepiecesError, ErrorCode, isNil, PrincipalType } from '@activepieces/shared'
import { FastifyRequest } from 'fastify'
import * as net from 'net'
import { platformService } from '../platform/platform.service'

/**
 * IP Allowlist middleware for enterprise platforms.
 * Controlled by AP_IP_ALLOWLIST_ENABLED feature flag.
 * Also skipped when no allowlist is configured on the platform (backward compatible).
 */
export async function ipAllowlistMiddleware(request: FastifyRequest): Promise<void> {
    // Feature flag gate
    if (process.env.AP_IP_ALLOWLIST_ENABLED !== 'true') {
        return
    }

    // Only check authenticated requests with a platform context
    if (request.principal?.type === PrincipalType.UNKNOWN) {
        return
    }

    const platformId = 'platform' in request.principal ? (request.principal as any).platform?.id : undefined
    if (isNil(platformId)) {
        return
    }

    const platform = await platformService.getOneOrThrow(platformId)
    const ipAllowlist = (platform as any).ipAllowlist as string[] | undefined

    // No allowlist configured — allow all (backward compatible)
    if (isNil(ipAllowlist) || ipAllowlist.length === 0) {
        return
    }

    const clientIp = extractClientIp(request)
    if (isNil(clientIp)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'Unable to determine client IP for allowlist check',
            },
        })
    }

    const isAllowed = ipAllowlist.some((cidr) => isIpInCidr(clientIp, cidr))
    if (!isAllowed) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: `IP address ${clientIp} is not in the platform's allowlist`,
            },
        })
    }
}

function extractClientIp(request: FastifyRequest): string | null {
    // Check X-Forwarded-For first (for reverse proxy/load balancer setups)
    const forwarded = request.headers['x-forwarded-for']
    if (forwarded) {
        const ips = typeof forwarded === 'string' ? forwarded.split(',') : forwarded
        return ips[0].trim()
    }
    // Check X-Real-IP
    const realIp = request.headers['x-real-ip']
    if (realIp) {
        return typeof realIp === 'string' ? realIp : realIp[0]
    }
    return request.ip ?? null
}

/**
 * Check if an IP address is within a CIDR range.
 * Supports both IPv4 and single IP addresses (treated as /32).
 */
function isIpInCidr(ip: string, cidr: string): boolean {
    // Handle single IP (no CIDR notation)
    if (!cidr.includes('/')) {
        return ip === cidr
    }

    const [range, bits] = cidr.split('/')
    const mask = parseInt(bits, 10)

    if (!net.isIPv4(ip) || !net.isIPv4(range)) {
        // For IPv6, do exact match only
        return ip === range
    }

    const ipNum = ipToNumber(ip)
    const rangeNum = ipToNumber(range)
    const maskNum = ~(2 ** (32 - mask) - 1)

    return (ipNum & maskNum) === (rangeNum & maskNum)
}

function ipToNumber(ip: string): number {
    return ip.split('.').reduce((sum, octet) => (sum << 8) + parseInt(octet, 10), 0) >>> 0
}
