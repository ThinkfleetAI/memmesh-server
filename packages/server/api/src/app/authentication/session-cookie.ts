import { AppSystemProp } from '@activepieces/server-shared'
import { FastifyReply } from 'fastify'
import { system } from '../helper/system/system'

/**
 * Cross-app session cookie helper.
 *
 * All product frontends (app.thinkfleet.ai, growth.thinkfleet.ai, shield.thinkfleet.ai)
 * share a single browser session via an HttpOnly cookie at `.thinkfleet.ai`.
 *
 * Env vars:
 *   - AP_SESSION_COOKIE_DOMAIN    (default undefined → host-only; prod/qa sets `.thinkfleet.ai`)
 *   - AP_SESSION_COOKIE_NAME      (default `ap_session`)
 *   - AP_SESSION_COOKIE_SECURE    (default `true`; set `false` for local http dev)
 *   - AP_SESSION_COOKIE_MAX_AGE_S (default 60*60*24*30 = 30 days)
 *
 * The cookie holds the same JWT we return in the AuthenticationResponse body
 * so existing `Authorization: Bearer` callers keep working unchanged. The
 * middleware prefers Authorization header, falls back to cookie.
 */

const DEFAULT_COOKIE_NAME = 'ap_session'
const DEFAULT_MAX_AGE_S = 60 * 60 * 24 * 30

function getConfig() {
    const domain = system.get(AppSystemProp.SESSION_COOKIE_DOMAIN) ?? undefined
    const name = system.get(AppSystemProp.SESSION_COOKIE_NAME) ?? DEFAULT_COOKIE_NAME
    const secureRaw = system.get(AppSystemProp.SESSION_COOKIE_SECURE) ?? 'true'
    const secure = secureRaw.toLowerCase() !== 'false'
    const maxAgeRaw = system.get(AppSystemProp.SESSION_COOKIE_MAX_AGE_S)
    const maxAge = maxAgeRaw ? Number.parseInt(maxAgeRaw, 10) : DEFAULT_MAX_AGE_S
    return { domain, name, secure, maxAge }
}

export function setSessionCookie(reply: FastifyReply, token: string): void {
    const cfg = getConfig()
    reply.setCookie(cfg.name, token, {
        domain: cfg.domain,
        path: '/',
        httpOnly: true,
        secure: cfg.secure,
        sameSite: 'lax',
        maxAge: cfg.maxAge,
    })
}

export function clearSessionCookie(reply: FastifyReply): void {
    const cfg = getConfig()
    reply.clearCookie(cfg.name, {
        domain: cfg.domain,
        path: '/',
    })
}

export function readSessionCookie(rawHeader: string | string[] | undefined): string | null {
    if (!rawHeader) return null
    const raw = Array.isArray(rawHeader) ? rawHeader.join('; ') : rawHeader
    const cfg = getConfig()
    const prefix = `${cfg.name}=`
    for (const part of raw.split(';')) {
        const trimmed = part.trim()
        if (trimmed.startsWith(prefix)) {
            const value = trimmed.slice(prefix.length)
            return value.length > 0 ? decodeURIComponent(value) : null
        }
    }
    return null
}
