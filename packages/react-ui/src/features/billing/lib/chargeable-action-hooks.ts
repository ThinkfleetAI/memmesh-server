import { useQuery } from '@tanstack/react-query';

import { chargeableActionApi } from './chargeable-action-api';

export const chargeableActionQueries = {
  /**
   * Caches the full list. The list is small (~14 rows) and changes
   * rarely, so 5-min staleTime is fine and keeps cost-confirmation
   * modals from refetching every time they open.
   */
  useList: () =>
    useQuery({
      queryKey: ['chargeable-actions'],
      queryFn: () => chargeableActionApi.list(),
      staleTime: 5 * 60 * 1000,
    }),
};
