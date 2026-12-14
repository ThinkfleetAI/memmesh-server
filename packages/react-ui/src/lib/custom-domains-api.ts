import { CustomDomain, SeekPage } from '@activepieces/shared';

import { api } from './api';

export const customDomainsApi = {
  list(): Promise<SeekPage<CustomDomain>> {
    return api.get<SeekPage<CustomDomain>>('/v1/flobyte/custom-domains');
  },

  create(domain: string): Promise<CustomDomain> {
    return api.post<CustomDomain>('/v1/flobyte/custom-domains', { domain });
  },

  delete(id: string): Promise<void> {
    return api.delete<void>(`/v1/flobyte/custom-domains/${id}`);
  },
};
