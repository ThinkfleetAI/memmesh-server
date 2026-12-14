import { CreateTrialLicenseKeyRequestBody } from '@activepieces/shared';

import { api } from './api';
import { flagsApi } from './flags-api';

export const requestTrialApi = {
  createKey(params: CreateTrialLicenseKeyRequestBody): Promise<void> {
    return api.post<void>(`/v1/license-keys`, params);
  },
  async contactSales(_params: ContactSalesRequest): Promise<void> {
    return;
  },
};

type ContactSalesRequest = {
  fullName: string;
  email: string;
  companyName: string;
  goal: string;
  numberOfEmployees: string;
};
