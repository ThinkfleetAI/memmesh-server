import {
  Brain,
  BrainCheckoutResponse,
  BuyerPurchasesResponse,
  CreateBrainRequest,
  SeekPage,
  SellerAccountStatusResponse,
  SellerEarningsResponse,
  UpdateBrainPricingRequest,
  UpdateBrainRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

// ─── The sell side (MR-14) ──────────────────────────────────────────
// Registering a brain, pricing it, publishing it, and getting paid for it.
// Note there is no "enter your bank details" call — that lives entirely inside
// Stripe's hosted Express onboarding, which is the whole point of Express.

const brainsBase = (projectId: string) => `/v1/projects/${projectId}/brains`;
const sellerBase = (projectId: string) =>
  `/v1/projects/${projectId}/seller-account`;

export const sellerBrainApi = {
  list(projectId: string): Promise<SeekPage<Brain>> {
    return api.get<SeekPage<Brain>>(brainsBase(projectId));
  },

  create(projectId: string, request: CreateBrainRequest): Promise<Brain> {
    return api.post<Brain, CreateBrainRequest>(brainsBase(projectId), request);
  },

  update(
    projectId: string,
    brainId: string,
    request: UpdateBrainRequest,
  ): Promise<Brain> {
    return api.patch<Brain, UpdateBrainRequest>(
      `${brainsBase(projectId)}/${brainId}`,
      request,
    );
  },

  setPricing(
    projectId: string,
    brainId: string,
    request: UpdateBrainPricingRequest,
  ): Promise<Brain> {
    return api.put<Brain, UpdateBrainPricingRequest>(
      `${brainsBase(projectId)}/${brainId}/pricing`,
      request,
    );
  },

  remove(projectId: string, brainId: string): Promise<void> {
    return api.delete<void>(`${brainsBase(projectId)}/${brainId}`);
  },
};

// ─── The buy side (MR-14b) ──────────────────────────────────────────

export const brainPurchaseApi = {
  /** Returns a Stripe Checkout URL, or tells us the buyer already has access. */
  checkout(projectId: string, brainId: string): Promise<BrainCheckoutResponse> {
    return api.post<BrainCheckoutResponse>(
      `/v1/projects/${projectId}/purchases/${brainId}/checkout`,
      {},
    );
  },

  cancel(projectId: string, brainId: string): Promise<{ success: boolean }> {
    return api.post<{ success: boolean }>(
      `/v1/projects/${projectId}/purchases/${brainId}/cancel`,
      {},
    );
  },

  mine(projectId: string): Promise<BuyerPurchasesResponse> {
    return api.get<BuyerPurchasesResponse>(
      `/v1/projects/${projectId}/purchases`,
    );
  },
};

export const sellerAccountApi = {
  status(projectId: string): Promise<SellerAccountStatusResponse> {
    return api.get<SellerAccountStatusResponse>(
      `${sellerBase(projectId)}/status`,
    );
  },

  /** Creates the Connect account if needed and returns a fresh onboarding link. */
  onboard(projectId: string): Promise<SellerAccountStatusResponse> {
    return api.post<SellerAccountStatusResponse>(
      `${sellerBase(projectId)}/onboard`,
      {},
    );
  },

  dashboardLink(projectId: string): Promise<{ url: string }> {
    return api.post<{ url: string }>(
      `${sellerBase(projectId)}/dashboard-link`,
      {},
    );
  },

  earnings(projectId: string): Promise<SellerEarningsResponse> {
    return api.get<SellerEarningsResponse>(`${sellerBase(projectId)}/earnings`);
  },
};

export function formatCents(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** Per-call prices are sub-cent, so show them per 1,000 calls — the unit sellers think in. */
export function formatPerCall(micros: number | null | undefined): string {
  if (!micros) return '—';
  const usdPerThousand = (micros * 1000) / 1_000_000;
  return `${new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(usdPerThousand)} / 1k calls`;
}
