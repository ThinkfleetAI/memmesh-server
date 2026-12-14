import { api } from '@/lib/api';

// ─── Secrets broker — audit view ────────────────────────────────────
// Read-only history of secret-access requests: every grant, deny, and revoke,
// with no secret material. The visible proof that credential access is scoped,
// time-boxed, and logged.

export type SecretGrantStatus = 'granted' | 'denied' | 'revoked' | 'expired';

export type SecretAccessGrant = {
  id: string;
  created: string;
  platformId: string;
  projectId: string | null;
  secretId: string | null;
  secretName: string;
  actor: string;
  reason: string | null;
  status: SecretGrantStatus;
  denyReason: string | null;
  grantedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
};

export const secretsApi = {
  listGrants(
    projectId: string,
    params: { limit?: number } = {},
  ): Promise<SecretAccessGrant[]> {
    return api.get<SecretAccessGrant[]>(
      `/v1/projects/${projectId}/secrets/grants`,
      params,
    );
  },
};
