// @thinkfleet/ui-shared — cross-app primitives for the platform, the platform,
// and Shield frontends. All three import from here; the auth app (Cognito
// hosted UI) is out of scope for this package.
//
// This package is a workspace source package (no dist build step); consumers
// import directly via the tsconfig.base.json path map.

// Product registry + plan gating.
export * from './plan/products'

// App switcher (env-var driven, plan-gated).
export * from './app-switcher/app-urls'
export * from './app-switcher/app-switcher'

// Cognito session types + URL helpers.
export * from './auth/cognito-session'
