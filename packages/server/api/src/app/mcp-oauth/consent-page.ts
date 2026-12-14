import { timingSafeEqual } from 'node:crypto'

/**
 * First-party OAuth consent screen for the MCP authorization server.
 *
 * Server-rendered on purpose: it is the only HTML the authorization server
 * serves, it must work before the SPA has a session, and keeping it static
 * (no script at all) lets it ship under a CSP of `default-src 'none'`.
 *
 * CSRF: the page carries the single-use consent token in a hidden field, and
 * the same token is set as an HttpOnly, SameSite=Strict cookie on the
 * response that renders the page. POST /v1/oauth/consent requires both to be
 * present and equal, so a cross-site form post (no Strict cookie) or a post
 * without the page's token is rejected.
 */

export const CONSENT_COOKIE_NAME = 'mcp_oauth_consent'
export const CONSENT_COOKIE_MAX_AGE_S = 10 * 60

export type ConsentPageParams = {
    clientName: string
    redirectUri: string
    isDynamicClient: boolean
    consentToken: string
    accountEmail: string | null
}

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

export function redirectHostOf(redirectUri: string): string {
    try {
        return new URL(redirectUri).host
    }
    catch {
        return redirectUri
    }
}

/** Page-specific CSP: no scripts, no framing, and form posts only to us and to
 *  the client's redirect origin (Chrome applies form-action to the redirect
 *  that follows the POST). */
export function consentPageCsp(redirectUri: string): string {
    let redirectOrigin = ''
    try {
        redirectOrigin = new URL(redirectUri).origin
    }
    catch {
        redirectOrigin = ''
    }
    return [
        'default-src \'none\'',
        'style-src \'unsafe-inline\'',
        'img-src \'self\' data:',
        `form-action 'self'${redirectOrigin ? ` ${redirectOrigin}` : ''}`,
        'frame-ancestors \'none\'',
        'base-uri \'none\'',
    ].join('; ')
}

export function consentTokensMatch(fromForm: unknown, fromCookie: unknown): boolean {
    if (typeof fromForm !== 'string' || typeof fromCookie !== 'string' || fromForm.length === 0) {
        return false
    }
    const a = Buffer.from(fromForm, 'utf8')
    const b = Buffer.from(fromCookie, 'utf8')
    return a.length === b.length && timingSafeEqual(a, b)
}

export function renderConsentPage(params: ConsentPageParams): string {
    const clientName = escapeHtml(params.clientName.slice(0, 120))
    const redirectHost = escapeHtml(redirectHostOf(params.redirectUri))
    const token = escapeHtml(params.consentToken)
    const account = params.accountEmail ? escapeHtml(params.accountEmail) : null
    const unverified = params.isDynamicClient
        ? '<p class="warn">This app registered itself and has not been reviewed by your administrator. Only approve it if you started this connection and recognise the address below.</p>'
        : ''

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Authorize access</title>
<style>
  :root { color-scheme: light dark; --bg:#f8fafc; --card:#ffffff; --fg:#0f172a; --muted:#64748b; --border:#e2e8f0; --primary:#0f172a; --primary-fg:#ffffff; --warn-bg:#fef3c7; --warn-fg:#92400e; }
  @media (prefers-color-scheme: dark) { :root { --bg:#020617; --card:#0f172a; --fg:#f8fafc; --muted:#94a3b8; --border:#1e293b; --primary:#f8fafc; --primary-fg:#0f172a; --warn-bg:#422006; --warn-fg:#fde68a; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:16px; background:var(--bg); color:var(--fg); font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  .card { width:100%; max-width:440px; background:var(--card); border:1px solid var(--border); border-radius:12px; padding:28px; }
  h1 { font-size:20px; margin:0 0 12px; line-height:1.3; }
  p { margin:0 0 12px; line-height:1.5; color:var(--muted); font-size:14px; }
  .host { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color:var(--fg); word-break:break-all; }
  .warn { background:var(--warn-bg); color:var(--warn-fg); border-radius:8px; padding:10px 12px; }
  ul { margin:0 0 16px; padding-left:20px; color:var(--fg); font-size:14px; line-height:1.6; }
  .actions { display:flex; gap:8px; justify-content:flex-end; margin-top:20px; }
  button { font:inherit; font-size:14px; font-weight:500; border-radius:8px; padding:9px 16px; cursor:pointer; border:1px solid var(--border); background:transparent; color:var(--fg); }
  button.primary { background:var(--primary); color:var(--primary-fg); border-color:var(--primary); }
</style>
</head>
<body>
<main class="card">
  <h1><strong>${clientName}</strong> wants to access your MemMesh memory</h1>
  ${account ? `<p>Signed in as <strong>${account}</strong>.</p>` : ''}
  <p>After you approve, you will be sent to <span class="host">${redirectHost}</span>.</p>
  ${unverified}
  <p>This app will be able to:</p>
  <ul>
    <li>Search and read memories in your workspace</li>
    <li>Save new memories on your behalf</li>
  </ul>
  <form method="post" action="consent">
    <input type="hidden" name="consent" value="${token}">
    <div class="actions">
      <button type="submit" name="decision" value="deny">Deny</button>
      <button type="submit" name="decision" value="approve" class="primary">Approve</button>
    </div>
  </form>
</main>
</body>
</html>`
}
