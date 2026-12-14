import { ChargeableAction, UpsertChargeableActionRequest } from '@activepieces/shared';

import { api } from '@/lib/api';

export const chargeableActionApi = {
  list(): Promise<ChargeableAction[]> {
    return api.get<ChargeableAction[]>('/v1/chargeable-actions');
  },

  upsert(body: UpsertChargeableActionRequest): Promise<ChargeableAction> {
    return api.post<ChargeableAction>('/v1/chargeable-actions', body);
  },
};
