import { api } from '@/lib/api';

export interface ComplianceExportResponse {
  userId: string;
  email: string;
  exportedAt: string;
  data: Record<string, unknown>;
}

export interface ComplianceEraseResponse {
  userId: string;
  erasedAt: string;
  fieldsAnonymized: number;
}

export const complianceApi = {
  exportUserData(userId: string) {
    return api.post<ComplianceExportResponse>('/v1/compliance/export', {
      userId,
    });
  },
  eraseUserData(userId: string) {
    return api.post<ComplianceEraseResponse>('/v1/compliance/erase', {
      userId,
    });
  },
};
