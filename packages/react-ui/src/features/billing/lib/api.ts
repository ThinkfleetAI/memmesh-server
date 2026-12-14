import {
  UpdateActiveFlowsAddonParams,
  CreateSubscriptionParams,
  CreateAICreditCheckoutSessionParams,
  CreatePlanCheckoutSessionParams,
  CreateSmsCreditCheckoutSessionParams,
  CreateVoiceMinuteCheckoutSessionParams,
  CreateWebSearchCreditCheckoutSessionParams,
  UpdateAICreditsAutoTopUpParams,
} from '@activepieces/shared';
import { ChargeableActionUnit, PlatformBillingInformation } from '@activepieces/shared';

import { api } from '@/lib/api';

export type CurrentBillLineItem = {
  slug: string;
  displayName: string;
  category: string;
  unit: ChargeableActionUnit;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
};

export type CurrentBill = {
  periodStart: string;
  periodEnd: string;
  lineItems: CurrentBillLineItem[];
  oneTimeTotalCents: number;
  recurringTotalCents: number;
  grandTotalCents: number;
};

export const platformBillingApi = {
  getSubscriptionInfo() {
    return api.get<PlatformBillingInformation>('/v1/platform-billing/info');
  },
  getCurrentBill() {
    return api.get<CurrentBill>('/v1/platform-billing/current-bill');
  },
  getIdentityStatus() {
    return api.get<{
      verified: boolean;
      verifiedAt: string | null;
      sessionId: string | null;
    }>('/v1/platform-billing/identity/status');
  },
  startIdentityVerification() {
    return api.post<{ url: string; sessionId: string }>(
      '/v1/platform-billing/identity/start',
      {},
    );
  },
  getPortalLink() {
    return api.post<string>('/v1/platform-billing/portal');
  },
  // Lago — used when LAGO_ENABLED=true on the platform. Customer
  // portal redirects to billing.thinkfleet.ai; wallet top-up
  // routes through Lago's wallet system instead of Stripe checkout.
  getLagoPortalLink() {
    return api.get<{ url: string }>('/v1/platform-billing/lago-portal');
  },
  lagoBuyCredits(params: {
    walletName: 'AI Credits' | 'Voice Minutes' | 'SMS Credits' | 'Web Searches' | 'Meeting Minutes';
    paidCredits: number;
  }) {
    return api.post<{ success: boolean }>(
      '/v1/platform-billing/lago-buy-credits',
      params,
    );
  },
  updateActiveFlowsLimits(params: UpdateActiveFlowsAddonParams) {
    return api.post<string>(
      '/v1/platform-billing/update-active-flows-addon',
      params,
    );
  },
  createSubscription(params: CreateSubscriptionParams) {
    return api.post<string>(
      '/v1/platform-billing/create-checkout-session',
      params,
    );
  },
  createAICreditCheckoutSession(
    params: CreateAICreditCheckoutSessionParams,
  ) {
    return api.post<{ stripeCheckoutUrl: string }>(
      '/v1/platform-billing/ai-credits/create-checkout-session',
      params,
    );
  },
  updateAutoTopUp(params: UpdateAICreditsAutoTopUpParams) {
    return api.post<{ stripeCheckoutUrl?: string }>(
      '/v1/platform-billing/ai-credits/auto-topup',
      params,
    );
  },
  createWebSearchCreditCheckoutSession(
    params: CreateWebSearchCreditCheckoutSessionParams,
  ) {
    return api.post<{ stripeCheckoutUrl: string }>(
      '/v1/platform-billing/web-searches/create-checkout-session',
      params,
    );
  },
  createSmsCreditCheckoutSession(
    params: CreateSmsCreditCheckoutSessionParams,
  ) {
    return api.post<{ stripeCheckoutUrl: string }>(
      '/v1/platform-billing/sms-credits/create-checkout-session',
      params,
    );
  },
  createVoiceMinuteCheckoutSession(
    params: CreateVoiceMinuteCheckoutSessionParams,
  ) {
    return api.post<{ stripeCheckoutUrl: string }>(
      '/v1/platform-billing/voice-minutes/create-checkout-session',
      params,
    );
  },
  createPlanCheckoutSession(params: CreatePlanCheckoutSessionParams) {
    return api.post<{ stripeCheckoutUrl?: string; redirectUrl?: string }>(
      '/v1/platform-billing/plan-checkout',
      params,
    );
  },
  getAvailablePlans() {
    return api.get<
      {
        id: string;
        name: string;
        monthlyPrice: string | null;
        yearlyPrice: string | null;
        featuresDescription: string | null;
        contactUsForPricing: boolean;
        activeFlowsLimit: number | null;
        includedAiCredits: number;
        includedWebSearches: number;
        agentsLimit: number | null;
        chatbotsLimit: number | null;
        knowledgeBaseDocumentsLimit: number | null;
        scheduledTasksLimit: number | null;
        channelsLimit: number | null;
        mcpToolsLimit: number | null;
        usersLimit: number | null;
        analyticsEnabled: boolean;
        ssoEnabled: boolean;
        customDomainsEnabled: boolean;
        auditLogEnabled: boolean;
        knowledgeBaseEnabled: boolean;
        mcpEnabled: boolean;
        agentsEnabled: boolean;
        chatbotsEnabled: boolean;
      }[]
    >('/v1/flobyte-admin/public/plans');
  },
};
