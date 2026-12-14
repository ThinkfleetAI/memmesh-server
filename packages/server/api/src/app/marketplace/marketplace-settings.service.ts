import {
    DEFAULT_MIN_PAYOUT_CENTS,
    DEFAULT_TAKE_RATE_BPS,
    isNil,
    MARKETPLACE_SETTINGS_SINGLETON_ID,
    MarketplaceSettings,
    UpdateMarketplaceSettingsRequest,
} from '@activepieces/shared'
import { repoFactory } from '../core/db/repo-factory'
import { MarketplaceSettingsEntity } from './marketplace-entity'

export const marketplaceSettingsRepository = repoFactory<MarketplaceSettings>(MarketplaceSettingsEntity)

/**
 * Platform marketplace economics — one row, super-admin owned.
 *
 * `get` self-heals: if the row doesn't exist (fresh install, or a deploy that
 * predates the settings table), it materialises the safe defaults — 20% take
 * rate and payouts DISABLED. Payouts default off deliberately: revenue still
 * accrues and is attributed, but no money leaves the platform until a human has
 * turned it on and checked the numbers.
 */
export const marketplaceSettingsService = {
    async get(): Promise<MarketplaceSettings> {
        const existing = await marketplaceSettingsRepository().findOneBy({
            id: MARKETPLACE_SETTINGS_SINGLETON_ID,
        })
        if (!isNil(existing)) {
            return existing
        }
        return marketplaceSettingsRepository().save({
            id: MARKETPLACE_SETTINGS_SINGLETON_ID,
            takeRateBps: DEFAULT_TAKE_RATE_BPS,
            minPayoutCents: DEFAULT_MIN_PAYOUT_CENTS,
            payoutsEnabled: false,
            currency: 'usd',
            // 0 = no cost netting and no price floor, i.e. exactly the behaviour
            // before these existed. An operator sets a real inference cost once
            // they know it.
            inferenceCostPerUnitMicros: 0,
            minPricePerCallMicros: 0,
        })
    },

    async update(request: UpdateMarketplaceSettingsRequest): Promise<MarketplaceSettings> {
        const current = await marketplaceSettingsService.get()
        await marketplaceSettingsRepository().update(
            { id: MARKETPLACE_SETTINGS_SINGLETON_ID },
            {
                ...(request.takeRateBps !== undefined ? { takeRateBps: request.takeRateBps } : {}),
                ...(request.minPayoutCents !== undefined ? { minPayoutCents: request.minPayoutCents } : {}),
                ...(request.payoutsEnabled !== undefined ? { payoutsEnabled: request.payoutsEnabled } : {}),
                ...(request.inferenceCostPerUnitMicros !== undefined ? { inferenceCostPerUnitMicros: request.inferenceCostPerUnitMicros } : {}),
                ...(request.minPricePerCallMicros !== undefined ? { minPricePerCallMicros: request.minPricePerCallMicros } : {}),
            },
        )
        return { ...current, ...request }
    },
}
