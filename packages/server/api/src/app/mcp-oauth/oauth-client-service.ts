import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

import {
    ActivepiecesError,
    apId,
    ErrorCode,
    isNil,
    OAUTH_CLIENT_ID_PREFIX,
    OAUTH_CLIENT_SECRET_PREFIX,
    OAuthClient,
    OAuthClientOrigin,
    OAuthClientWithSecret,
    Platform,
    SeekPage,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { OAuthClientEntity } from './oauth-client-entity'

type OAuthClientRow = OAuthClient & { platform: Platform, hashedSecret: string | null }

export const oauthClientRepository = repoFactory<OAuthClientRow>(OAuthClientEntity)

function randomSecret(prefix: string): string {
    return `${prefix}${randomBytes(32).toString('base64url')}`
}

function hashValue(value: string): string {
    return createHash('sha256').update(value).digest('hex')
}

/** Compare hashes without leaking, via timing, how much of one matched. */
function hashesMatch(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8')
    const right = Buffer.from(b, 'utf8')
    return left.length === right.length && timingSafeEqual(left, right)
}

/** Strip the hash (and the join) before anything leaves the server. */
function toApi(row: OAuthClientRow): OAuthClient {
    return {
        id: row.id,
        created: row.created,
        updated: row.updated,
        platformId: row.platformId,
        clientId: row.clientId,
        displayName: row.displayName,
        redirectUris: row.redirectUris,
        origin: row.origin,
        secretPrefix: row.secretPrefix,
        secretRotatedAt: row.secretRotatedAt,
        lastUsedAt: row.lastUsedAt,
        revoked: row.revoked,
    }
}

/**
 * A redirect URI must be https, or loopback http for locally-run clients
 * (MCP Inspector, a native client on an ephemeral port).
 *
 * Unlike the previous shim, this IS the security boundary — there is no
 * upstream allowlist behind it any more, so an over-permissive check here is an
 * open redirect that hands authorization codes to whoever asked.
 */
export function isValidRedirectUri(uri: string): boolean {
    try {
        const parsed = new URL(uri)
        if (parsed.protocol === 'https:') {
            // Fragments are forbidden on redirect URIs (RFC 6749 §3.1.2) and a
            // wildcard host is never a real callback.
            return parsed.hash === '' && !parsed.hostname.includes('*')
        }
        return parsed.protocol === 'http:'
            && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(parsed.hostname)
            && parsed.hash === ''
    }
    catch {
        return false
    }
}

/** Don't write on every call just to touch lastUsedAt. */
const LAST_USED_THROTTLE_MS = 60_000

/**
 * Backstop on self-registration. `/register` is unauthenticated by definition —
 * nobody is signed in yet — so without a ceiling anyone can grow this table
 * forever by varying the name or callback. Deduplication (below) collapses the
 * legitimate traffic to a handful of rows, which is what makes a cap this low
 * safe: real deployments have one row per AI platform, not per user.
 */
const MAX_DYNAMIC_CLIENTS_PER_PLATFORM = 200

function isLoopbackHost(hostname: string): boolean {
    return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname)
}

/**
 * Sorted and de-duplicated, so two registrations differing only in ordering are
 * recognised as the same client rather than becoming two rows.
 */
function normalizeRedirectUris(uris: string[]): string[] {
    return Array.from(new Set(uris)).sort()
}

/**
 * Redirect matching, RFC 8252 §7.3.
 *
 * Exact string equality, with ONE exception: a natively-installed client
 * (Claude Code, MCP Inspector) binds an ephemeral loopback port it cannot know
 * at registration time, and the spec requires the authorization server to allow
 * any port for loopback redirects. Matching those on the exact string would
 * mean a native client can never redeem its own registration.
 *
 * The exception is deliberately narrow — same scheme, same loopback host, same
 * path, port ignored. Everything else is byte-exact, because prefix or
 * subdomain matching here is the classic open redirect.
 */
export function redirectUriMatches(registered: string, presented: string): boolean {
    if (registered === presented) {
        return true
    }
    try {
        const a = new URL(registered)
        const b = new URL(presented)
        return a.protocol === 'http:'
            && b.protocol === 'http:'
            && isLoopbackHost(a.hostname)
            && isLoopbackHost(b.hostname)
            && a.hostname === b.hostname
            && a.pathname === b.pathname
            && a.search === b.search
    }
    catch {
        return false
    }
}

export const oauthClientService = (log: FastifyBaseLogger) => ({
    /**
     * Register a MANAGED client. The secret is returned HERE AND NOWHERE ELSE —
     * only its hash is persisted, so this response is the admin's one chance to
     * copy it.
     */
    async create({ platformId, displayName, redirectUris }: {
        platformId: string
        displayName: string
        redirectUris: string[]
    }): Promise<OAuthClientWithSecret> {
        assertRedirectUris(redirectUris)
        const clientSecret = randomSecret(OAUTH_CLIENT_SECRET_PREFIX)
        const now = new Date().toISOString()
        const saved = await oauthClientRepository().save({
            id: apId(),
            platformId,
            clientId: randomSecret(OAUTH_CLIENT_ID_PREFIX),
            displayName,
            redirectUris,
            origin: OAuthClientOrigin.MANAGED,
            hashedSecret: hashValue(clientSecret),
            secretPrefix: clientSecret.slice(0, OAUTH_CLIENT_SECRET_PREFIX.length + 6),
            secretRotatedAt: now,
            lastUsedAt: null,
            revoked: false,
        })
        return { ...toApi(saved as OAuthClientRow), clientSecret }
    },

    /**
     * Register a DYNAMIC client (RFC 7591). Public: no secret is minted, so the
     * client must use PKCE. A browser client cannot keep a credential, and one
     * we minted and handed over would be a credential published to the world.
     *
     * REGISTRATION IS IDEMPOTENT. Claude registers with the same client_name and
     * the same callback on every install, so minting a fresh row each time would
     * give one row per user who connects — unbounded growth behind an
     * unauthenticated endpoint, and an admin page that is a wall of rows all
     * called "Claude". Identical registrations therefore return the identical
     * client. The client row is a callback allowlist, not an identity: WHO a
     * token reaches is decided later by whoever signs in, so many users sharing
     * one client row share nothing else.
     */
    async registerDynamic({ platformId, displayName, redirectUris }: {
        platformId: string
        displayName: string
        redirectUris: string[]
    }): Promise<OAuthClient> {
        const normalized = normalizeRedirectUris(redirectUris)
        assertRedirectUris(normalized)

        const existing = await oauthClientRepository()
            .createQueryBuilder('c')
            .where('c."platformId" = :platformId', { platformId })
            .andWhere('c.origin = :origin', { origin: OAuthClientOrigin.DYNAMIC })
            .andWhere('c."displayName" = :displayName', { displayName })
            .andWhere('c."redirectUris" = CAST(:uris AS jsonb)', { uris: JSON.stringify(normalized) })
            .getOne()

        // Return a REVOKED match as-is rather than minting a replacement. An
        // admin who revokes a connector expects it to stay revoked; handing back
        // a fresh client id would let anything that can re-register walk around
        // the revocation. The caller gets an id that /authorize then refuses,
        // which is the correct outcome.
        if (!isNil(existing)) {
            return toApi(existing)
        }

        const count = await oauthClientRepository().countBy({ platformId, origin: OAuthClientOrigin.DYNAMIC })
        if (count >= MAX_DYNAMIC_CLIENTS_PER_PLATFORM) {
            log.warn({ platformId, count }, '[OAuth] dynamic client registration refused — per-platform ceiling reached')
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Too many registered clients on this platform' },
            })
        }

        const saved = await oauthClientRepository().save({
            id: apId(),
            platformId,
            clientId: randomSecret(OAUTH_CLIENT_ID_PREFIX),
            displayName,
            redirectUris: normalized,
            origin: OAuthClientOrigin.DYNAMIC,
            hashedSecret: null,
            secretPrefix: null,
            secretRotatedAt: null,
            lastUsedAt: null,
            revoked: false,
        })
        return toApi(saved as OAuthClientRow)
    },

    /**
     * Issue a fresh secret and invalidate the old one immediately.
     *
     * There is deliberately no grace period where both work: a rotation is
     * usually a response to a leak, and "the old one still works for an hour"
     * is exactly the property you're rotating to destroy.
     */
    async rotateSecret({ id, platformId }: { id: string, platformId: string }): Promise<OAuthClientWithSecret> {
        const row = await this.getOneOrThrow({ id, platformId })
        if (row.origin !== OAuthClientOrigin.MANAGED) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Only MANAGED clients have a secret to rotate; dynamic clients are public and use PKCE.' },
            })
        }
        const clientSecret = randomSecret(OAUTH_CLIENT_SECRET_PREFIX)
        await oauthClientRepository().update({ id }, {
            hashedSecret: hashValue(clientSecret),
            secretPrefix: clientSecret.slice(0, OAUTH_CLIENT_SECRET_PREFIX.length + 6),
            secretRotatedAt: new Date().toISOString(),
        })
        const updated = await this.getOneOrThrow({ id, platformId })
        return { ...updated, clientSecret }
    },

    async list({ platformId, cursorRequest, limit }: {
        platformId: string
        cursorRequest: string | null
        limit: number
    }): Promise<SeekPage<OAuthClient>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: OAuthClientEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const query = oauthClientRepository()
            .createQueryBuilder('oauth_client')
            .where('oauth_client."platformId" = :platformId', { platformId })
        const { data, cursor } = await paginator.paginate(query)
        return paginationHelper.createPage(data.map(toApi), cursor)
    },

    async getOneOrThrow({ id, platformId }: { id: string, platformId: string }): Promise<OAuthClient> {
        const row = await oauthClientRepository().findOneBy({ id })
        if (isNil(row) || row.platformId !== platformId) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'oauth_client', entityId: id },
            })
        }
        return toApi(row)
    },

    async update({ id, platformId, request }: {
        id: string
        platformId: string
        request: { displayName?: string, redirectUris?: string[], revoked?: boolean }
    }): Promise<OAuthClient> {
        await this.getOneOrThrow({ id, platformId })
        if (!isNil(request.redirectUris)) {
            assertRedirectUris(request.redirectUris)
        }
        await oauthClientRepository().update({ id }, {
            ...(isNil(request.displayName) ? {} : { displayName: request.displayName }),
            ...(isNil(request.redirectUris) ? {} : { redirectUris: request.redirectUris }),
            ...(isNil(request.revoked) ? {} : { revoked: request.revoked }),
        })
        return this.getOneOrThrow({ id, platformId })
    },

    /** Deleting cascades to this client's live tokens (FK ON DELETE CASCADE). */
    async delete({ id, platformId }: { id: string, platformId: string }): Promise<void> {
        await this.getOneOrThrow({ id, platformId })
        await oauthClientRepository().delete({ id })
    },

    /**
     * Resolve a presented `client_id` for the authorize/token endpoints.
     * Returns null for unknown OR revoked — the caller must not distinguish
     * them, or this becomes an oracle for which client ids exist.
     */
    async resolveByClientId(clientId: string): Promise<OAuthClientRow | null> {
        const row = await oauthClientRepository().findOneBy({ clientId })
        if (isNil(row) || row.revoked) {
            return null
        }
        return row
    },

    /** Resolve a client by its row id (consent screen). Null when unknown or revoked. */
    async resolveById(id: string): Promise<OAuthClientRow | null> {
        const row = await oauthClientRepository().findOneBy({ id })
        if (isNil(row) || row.revoked) {
            return null
        }
        return row
    },

    /**
     * Verify a MANAGED client's secret. DYNAMIC clients are public — they have
     * no secret, and presenting one for them is not "correct by default": it
     * means the caller is confused about which client it is.
     */
    verifySecret(row: OAuthClientRow, presented: string | undefined): boolean {
        if (row.origin === OAuthClientOrigin.DYNAMIC) {
            return isNil(presented)
        }
        if (isNil(presented) || isNil(row.hashedSecret)) {
            return false
        }
        return hashesMatch(hashValue(presented), row.hashedSecret)
    },

    /** No prefix or subdomain matching — that's how open redirects happen. The
     *  only latitude is the loopback port, per RFC 8252 §7.3. */
    allowsRedirectUri(row: OAuthClientRow, redirectUri: string): boolean {
        return row.redirectUris.some((registered) => redirectUriMatches(registered, redirectUri))
    },

    touchLastUsed(row: OAuthClientRow): void {
        const staleBy = isNil(row.lastUsedAt)
            ? Infinity
            : Date.now() - new Date(row.lastUsedAt).getTime()
        if (staleBy <= LAST_USED_THROTTLE_MS) {
            return
        }
        // Fire-and-forget: failed bookkeeping must not fail the handshake.
        void oauthClientRepository()
            .update({ id: row.id }, { lastUsedAt: new Date().toISOString() })
            .catch((err) => log.warn({ err, oauthClientId: row.id }, 'failed to touch oauth client lastUsedAt'))
    },
})

function assertRedirectUris(redirectUris: string[]): void {
    const rejected = redirectUris.filter((uri) => !isValidRedirectUri(uri))
    if (rejected.length > 0) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `redirect_uris must be https (or http on loopback) with no fragment: ${rejected.join(', ')}` },
        })
    }
}
