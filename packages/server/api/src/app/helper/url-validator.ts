import dns from 'node:dns/promises'
import { isIPv4 } from 'node:net'

const PRIVATE_IP_RANGES = [
    /^127\./,
    /^10\./,
    /^172\.(1[6-9]|2\d|3[01])\./,
    /^192\.168\./,
    /^169\.254\./,
    /^0\./,
]

function isPrivateIp(ip: string): boolean {
    return PRIVATE_IP_RANGES.some((range) => range.test(ip))
}

export async function validateUrlForSsrf(urlString: string): Promise<void> {
    let parsed: URL
    try {
        parsed = new URL(urlString)
    }
    catch {
        throw new Error(`Invalid URL: ${urlString}`)
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error(`Disallowed protocol: ${parsed.protocol}. Only http and https are allowed.`)
    }

    const hostname = parsed.hostname
    if (hostname === 'localhost' || hostname === '[::1]') {
        throw new Error('Requests to localhost are not allowed')
    }

    if (isIPv4(hostname) && isPrivateIp(hostname)) {
        throw new Error(`Requests to private IP addresses are not allowed: ${hostname}`)
    }

    try {
        const addresses = await dns.resolve4(hostname)
        for (const addr of addresses) {
            if (isPrivateIp(addr)) {
                throw new Error(`Hostname ${hostname} resolves to private IP ${addr}, which is not allowed`)
            }
        }
    }
    catch (err: unknown) {
        if (err instanceof Error && err.message.includes('not allowed')) {
            throw err
        }
    }
}
