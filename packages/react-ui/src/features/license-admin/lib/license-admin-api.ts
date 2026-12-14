import { api } from '@/lib/api';

/** Plan tier label as returned by billing. Free-form string —
 *  whatever Lago's plan_code says ("pro_2026", "starter", etc.). */
export type LicenseTier = string;
export type LicenseEnvironment = 'desktop' | 'self_host_saas' | 'thinkfleet_saas';

/** Convenience constants for the issue-license-key form. We still
 *  expose these as defaults but the field is free-form text. */
export const COMMON_TIERS = ['free', 'pro', 'team', 'enterprise'] as const;

// ── License keys ─────────────────────────────────────────────────────

export type LicenseKeySummary = {
  id: string;
  customerId: string;
  keyPreview: string;
  planTier: LicenseTier;
  environment: LicenseEnvironment;
  memoryCap: number;
  features: string[];
  label: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  created: string;
};

export type IssueLicenseKeyRequest = {
  customerId: string;
  planTier: LicenseTier;
  environment: LicenseEnvironment;
  memoryCap: number;
  features?: string[];
  hostBinding?: string;
  expiresAt?: string;
  label?: string;
};

export type IssueLicenseKeyResponse = LicenseKeySummary & {
  /** Raw key — returned ONCE at issuance. Display, copy, then dispose. */
  rawKey: string;
};

// ── Platform license state (multi-tenant cap claims) ─────────────────

export type PlatformLicenseState = {
  platformId: string;
  planTier: LicenseTier;
  memoryCap: number;
  features: string[];
  hostBinding: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  updated: string;
};

export type UpsertPlatformLicenseStateRequest = {
  planTier: LicenseTier;
  memoryCap: number;
  features?: string[];
  hostBinding?: string;
  expiresAt?: string;
  revokedAt?: string;
};

export const licenseAdminApi = {
  // ── License keys ───────────────────────────────────────────────
  async listKeys(customerId: string): Promise<LicenseKeySummary[]> {
    return api.get<LicenseKeySummary[]>(
      `/v1/license/admin/keys`,
      { customerId },
    );
  },

  async issueKey(body: IssueLicenseKeyRequest): Promise<IssueLicenseKeyResponse> {
    return api.post<IssueLicenseKeyResponse>('/v1/license/admin/issue', body);
  },

  async revokeKey(id: string): Promise<void> {
    await api.post<void>(`/v1/license/admin/revoke/${id}`, {});
  },

  // ── Platform license states ────────────────────────────────────
  async listPlatforms(): Promise<PlatformLicenseState[]> {
    return api.get<PlatformLicenseState[]>('/v1/license/admin/platforms');
  },

  async getPlatform(platformId: string): Promise<PlatformLicenseState> {
    return api.get<PlatformLicenseState>(
      `/v1/license/admin/platforms/${platformId}`,
    );
  },

  async upsertPlatform(
    platformId: string,
    body: UpsertPlatformLicenseStateRequest,
  ): Promise<PlatformLicenseState> {
    return api.put<PlatformLicenseState>(
      `/v1/license/admin/platforms/${platformId}`,
      body,
    );
  },

  async revokePlatform(platformId: string): Promise<void> {
    await api.post<void>(
      `/v1/license/admin/platforms/${platformId}/revoke`,
      {},
    );
  },

  async restorePlatform(platformId: string): Promise<void> {
    await api.post<void>(
      `/v1/license/admin/platforms/${platformId}/restore`,
      {},
    );
  },

  async syncFromBilling(
    platformId: string,
    lagoCustomerId: string,
  ): Promise<{
    synced: boolean;
    planTier: LicenseTier;
    memoryCap: number;
    features: string[];
    source: 'billing' | 'fallback';
  }> {
    return api.post(
      `/v1/license/admin/platforms/${platformId}/sync-from-billing`,
      { lagoCustomerId },
    );
  },

  // ── Self-serve activation codes ────────────────────────────────────
  // Authenticated user → POST /v1/license/codes → mints a one-time
  // activation code their local engine install will redeem via
  // POST /v1/license/register. The redeem endpoint is public (the
  // code itself is the credential), so the UI just needs to show the
  // user the code clearly enough to copy-paste into the runner.

  async mintActivationCode(body: {
    intendedPlanTier?: LicenseTier;
    intendedEnvironment?: LicenseEnvironment;
    intendedMemoryCap?: number;
    intendedFeatures?: string[];
    intendedLabel?: string;
    ttlMinutes?: number;
  }): Promise<{
    code: string;
    expiresAt: string;
    intendedPlanTier: LicenseTier;
    intendedEnvironment: LicenseEnvironment;
    intendedMemoryCap: number;
    intendedFeatures: string[];
  }> {
    return api.post('/v1/license/codes', body);
  },
};
