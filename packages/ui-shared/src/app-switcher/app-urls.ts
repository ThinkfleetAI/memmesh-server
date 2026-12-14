import type { ProductApp } from '../plan/products'

/**
 * Env var contract for app URLs. Each standalone frontend reads these at build
 * or runtime and injects them into the app switcher. An empty / undefined URL
 * hides that app from the switcher entirely — useful for enterprise self-hosts
 * that only run a subset of the apps.
 *
 *   AP_AUTH_APP_URL        — Cognito hosted UI custom domain (e.g. https://auth.thinkfleet.ai)
 *   AP_DEVELOPER_APP_URL   — platform / developer app
 *   AP_GROWTH_APP_URL      — the platform app
 *   AP_SHIELD_APP_URL      — Shield app
 *
 * Each consuming app must expose these via its bundler's env mechanism (Vite:
 * `import.meta.env.VITE_AP_*` or at runtime from a `/config.json` it fetches).
 * This module only cares about the resolved map.
 */
export type AppUrlMap = {
    auth?: string
    platform?: string
    growth?: string
    shield?: string
}

export function buildAppUrlMap(source: Partial<Record<string, string | undefined>>): AppUrlMap {
    return {
        auth: source['AP_AUTH_APP_URL'] || undefined,
        platform: source['AP_DEVELOPER_APP_URL'] || undefined,
        growth: source['AP_GROWTH_APP_URL'] || undefined,
        shield: source['AP_SHIELD_APP_URL'] || undefined,
    }
}

export function urlForApp(urls: AppUrlMap, app: ProductApp): string | undefined {
    return urls[app]
}
