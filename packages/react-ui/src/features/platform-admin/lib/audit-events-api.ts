import {
  AuditEvent,
  ListAuditEventsRequest,
  SeekPage,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const auditEventsApi = {
  list(request: ListAuditEventsRequest) {
    return api.get<SeekPage<AuditEvent>>('/v1/audit-events', request);
  },
  exportCsv(
    request: Omit<ListAuditEventsRequest, 'cursor' | 'limit'>,
  ): Promise<string> {
    return api.get<string>(
      '/v1/audit-events/export',
      { ...request, format: 'csv' },
      { responseType: 'blob' } as any,
    );
  },
};
