import { api } from '@/lib/api';

export type CognitoMfaConfig = {
  configured: boolean;
  mfaEnabled: boolean;
  mfaConfiguration: 'OFF' | 'ON' | 'OPTIONAL';
  softwareTokenEnabled: boolean;
  smsEnabled: boolean;
};

export const mfaApi = {
  getConfig() {
    return api.get<CognitoMfaConfig>('/v1/authn/cognito-admin/mfa');
  },
  setConfig(params: {
    mfaConfiguration: 'OFF' | 'ON' | 'OPTIONAL';
    enableSoftwareToken: boolean;
  }) {
    return api.post<{ success: boolean }>(
      '/v1/authn/cognito-admin/mfa',
      params,
    );
  },
};
