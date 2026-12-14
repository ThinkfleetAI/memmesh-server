import { PlatformWithoutSensitiveData } from '@activepieces/shared'
import { onRequestAsyncHookHandler } from 'fastify'

/**
 * Feature-gating hooks for platform capabilities.
 * In the open-source edition every feature is unconditionally available,
 * so each hook simply proceeds without performing any check.
 */

export function platformMustHaveFeatureEnabled(
    _predicate: (p: PlatformWithoutSensitiveData) => boolean,
): onRequestAsyncHookHandler {
    return async () => { /* all features enabled */ }
}

export const projectMustBeTeamType: onRequestAsyncHookHandler = async () => {
    /* team project check skipped */
}

export const platformMustBeOwnedByCurrentUser: onRequestAsyncHookHandler = async () => {
    /* ownership check skipped */
}

export const platformToEditMustBeOwnedByCurrentUser: onRequestAsyncHookHandler = async () => {
    /* edit-ownership check skipped */
}
