import {
  MarketplaceSettings,
  UpdateMarketplaceSettingsRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/** Super-admin console: platform marketplace economics (take rate, payouts). */
export const marketplaceSettingsApi = {
  get(): Promise<MarketplaceSettings> {
    return api.get<MarketplaceSettings>('/v1/flobyte-admin/marketplace-settings');
  },

  update(request: UpdateMarketplaceSettingsRequest): Promise<MarketplaceSettings> {
    return api.put<MarketplaceSettings, UpdateMarketplaceSettingsRequest>(
      '/v1/flobyte-admin/marketplace-settings',
      request,
    );
  },
};
