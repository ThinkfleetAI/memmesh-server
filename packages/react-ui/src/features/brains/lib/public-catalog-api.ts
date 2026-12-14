import { CatalogBrain, SeekPage } from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * The PUBLIC storefront — no authentication.
 *
 * Deliberately its own client rather than reusing the authed catalog API: this
 * one must work for a logged-out visitor, so it must never touch the auth
 * interceptor's token or redirect to sign-in on a 401.
 */
export const publicCatalogApi = {
  list(
    params: { search?: string; domain?: string } = {},
  ): Promise<SeekPage<CatalogBrain>> {
    return api.get<SeekPage<CatalogBrain>>('/v1/brains/public-catalog', params);
  },

  get(brainId: string): Promise<CatalogBrain> {
    return api.get<CatalogBrain>(`/v1/brains/public-catalog/${brainId}`);
  },
};

/** What this brain costs, in the units a buyer thinks in. */
export function catalogPriceLabel(brain: CatalogBrain): string {
  const perCall = brain.pricePerCallMicros
    ? `$${((brain.pricePerCallMicros * 1000) / 1_000_000).toFixed(
        2,
      )} / 1k calls`
    : null;
  const monthly = brain.monthlyPriceCents
    ? `$${(brain.monthlyPriceCents / 100).toFixed(0)} / mo`
    : null;

  if (!brain.paid) return 'Free';
  return [monthly, perCall].filter(Boolean).join(' + ') || 'Paid';
}
