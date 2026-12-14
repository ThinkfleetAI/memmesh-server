import React from 'react'
import type { AppUrlMap } from './app-urls'
import { urlForApp } from './app-urls'
import type { ProductApp, ProductDescriptor } from '../plan/products'
import { PRODUCTS, isProductEnabled } from '../plan/products'

export type AppSwitcherItem = {
    app: ProductApp
    product: ProductDescriptor
    url: string
    isCurrent: boolean
}

export type ResolveAppSwitcherOptions = {
    /** Current app (so we can flag isCurrent on the matching entry). */
    currentApp: ProductApp
    /** Tenant's `plan.enabledProducts`. If undefined, nothing shows. */
    enabledProducts: readonly string[] | undefined | null
    /** Resolved env var URLs. Missing URL for a product hides it entirely. */
    urls: AppUrlMap
}

/**
 * Resolve the visible app switcher entries:
 * 1. Only standalone-app products (platform/growth/shield) are candidates
 * 2. Must be in the tenant's enabledProducts
 * 3. Must have a configured URL (env var set)
 *
 * This lets enterprise deploys hide apps by simply not setting the URL env var.
 */
export function resolveAppSwitcherItems(opts: ResolveAppSwitcherOptions): AppSwitcherItem[] {
    const { currentApp, enabledProducts, urls } = opts
    const items: AppSwitcherItem[] = []
    for (const app of ['platform', 'growth', 'shield'] as ProductApp[]) {
        const product = PRODUCTS[app]
        if (!isProductEnabled(enabledProducts, product.id)) continue
        const url = urlForApp(urls, app)
        if (!url) continue
        items.push({ app, product, url, isCurrent: app === currentApp })
    }
    return items
}

type AppSwitcherProps = ResolveAppSwitcherOptions & {
    /** Optional render prop so host apps can apply their own styling. */
    renderItem?: (item: AppSwitcherItem) => React.ReactNode
    /** Called when the user selects an app. Host apps can intercept for analytics. */
    onSelect?: (item: AppSwitcherItem) => void
}

/**
 * Headless-style switcher. Default rendering is a minimal `<ul>` — host apps
 * almost always provide their own renderItem that matches the app's chrome.
 */
export function AppSwitcher(props: AppSwitcherProps): React.ReactElement | null {
    const items = resolveAppSwitcherItems(props)
    if (items.length === 0) return null

    const handleClick = (item: AppSwitcherItem, e: React.MouseEvent) => {
        if (item.isCurrent) {
            e.preventDefault()
            return
        }
        props.onSelect?.(item)
    }

    return (
        <ul className="ts-app-switcher" data-testid="app-switcher">
            {items.map((item) => (
                <li key={item.app} data-app={item.app} data-current={item.isCurrent}>
                    {props.renderItem ? (
                        props.renderItem(item)
                    ) : (
                        <a
                            href={item.url}
                            onClick={(e) => handleClick(item, e)}
                            aria-current={item.isCurrent ? 'page' : undefined}
                        >
                            {item.product.name}
                        </a>
                    )}
                </li>
            ))}
        </ul>
    )
}
