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
import { QueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { internalErrorToast } from '@/components/ui/sonner';

import { platformBillingApi } from './api';

export const billingKeys = {
  platformSubscription: (platformId: string) =>
    ['platform-billing-subscription', platformId] as const,
};

export const billingMutations = {
  usePortalLink: () => {
    return useMutation({
      mutationFn: async () => {
        const portalLink = await platformBillingApi.getPortalLink();
        window.open(portalLink, '_blank');
      },
      onError: () => {
        toast.error(t('Failed to open billing portal'), {
          description: t(
            'The billing portal could not be opened. Please contact support.',
          ),
          duration: 5000,
        });
      },
    });
  },
  useLagoPortalLink: (mode: 'redirect' | 'newTab' = 'newTab') => {
    return useMutation({
      mutationFn: async () => {
        const { url } = await platformBillingApi.getLagoPortalLink();
        if (mode === 'redirect') {
          window.location.href = url;
        } else {
          window.open(url, '_blank');
        }
      },
      onError: () => {
        toast.error(t('Subscription portal unavailable'), {
          description: t(
            'The subscription portal is not yet available for this platform.',
          ),
          duration: 5000,
        });
      },
    });
  },
  useLagoBuyCredits: (onSuccess?: () => void) => {
    return useMutation({
      mutationFn: async (params: {
        walletName: 'AI Credits' | 'Voice Minutes' | 'SMS Credits' | 'Web Searches' | 'Meeting Minutes';
        paidCredits: number;
      }) => {
        return platformBillingApi.lagoBuyCredits(params);
      },
      onSuccess: () => {
        toast.success(t('Credits added to your wallet'), { duration: 3000 });
        onSuccess?.();
      },
      onError: (error: Error) => {
        toast.error(t('Purchase failed'), {
          description: error.message || t('Top-up could not be completed. Ensure a payment method is on file in the Subscription Portal.'),
          duration: 5000,
        });
      },
    });
  },
  useUpdateActiveFlowsLimit: (setIsOpen?: (isOpen: boolean) => void) => {
    const navigate = useNavigate();
    return useMutation({
      mutationFn: (params: UpdateActiveFlowsAddonParams) =>
        platformBillingApi.updateActiveFlowsLimits(params),
      onSuccess: (url) => {
        setIsOpen?.(false);
        navigate(url);
        toast.success(t('Plan updated successfully'), {
          duration: 3000,
        });
      },
      onError: () => {
        navigate(`/platform/setup/billing/error`);
      },
    });
  },
  useCreateSubscription: (setIsOpen?: (isOpen: boolean) => void) => {
    return useMutation({
      mutationFn: async (params: CreateSubscriptionParams) => {
        const checkoutSessionURl = await platformBillingApi.createSubscription(
          params,
        );
        window.open(checkoutSessionURl, '_blank');
      },
      onSuccess: () => {
        setIsOpen?.(false);
      },
      onError: (error) => {
        toast.error(t('Starting Subscription failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
  useCreateAICreditCheckoutSession: (setIsOpen?: (isOpen: boolean) => void) => {
    return useMutation({
      mutationFn: async (params: CreateAICreditCheckoutSessionParams) => {
        const { stripeCheckoutUrl } =
          await platformBillingApi.createAICreditCheckoutSession(params);
        window.open(stripeCheckoutUrl, '_blank');
      },
      onSuccess: () => {
        setIsOpen?.(false);
      },
      onError: (error) => {
        toast.error(t('Starting Checkout Session failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
  useCreateWebSearchCreditCheckoutSession: (setIsOpen?: (isOpen: boolean) => void) => {
    return useMutation({
      mutationFn: async (params: CreateWebSearchCreditCheckoutSessionParams) => {
        const { stripeCheckoutUrl } =
          await platformBillingApi.createWebSearchCreditCheckoutSession(params);
        window.open(stripeCheckoutUrl, '_blank');
      },
      onSuccess: () => {
        setIsOpen?.(false);
      },
      onError: (error) => {
        toast.error(t('Starting Checkout Session failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
  useCreateSmsCreditCheckoutSession: (setIsOpen?: (isOpen: boolean) => void) => {
    return useMutation({
      mutationFn: async (params: CreateSmsCreditCheckoutSessionParams) => {
        const { stripeCheckoutUrl } =
          await platformBillingApi.createSmsCreditCheckoutSession(params);
        window.open(stripeCheckoutUrl, '_blank');
      },
      onSuccess: () => {
        setIsOpen?.(false);
      },
      onError: (error) => {
        toast.error(t('Starting Checkout Session failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
  useCreateVoiceMinuteCheckoutSession: (setIsOpen?: (isOpen: boolean) => void) => {
    return useMutation({
      mutationFn: async (params: CreateVoiceMinuteCheckoutSessionParams) => {
        const { stripeCheckoutUrl } =
          await platformBillingApi.createVoiceMinuteCheckoutSession(params);
        window.open(stripeCheckoutUrl, '_blank');
      },
      onSuccess: () => {
        setIsOpen?.(false);
      },
      onError: (error) => {
        toast.error(t('Starting Checkout Session failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
  useUpdateAutoTopUp: (queryClient: QueryClient) => {
    return useMutation({
      mutationFn: async (params: UpdateAICreditsAutoTopUpParams) => {
        const { stripeCheckoutUrl } = await platformBillingApi.updateAutoTopUp(
          params,
        );
        if (stripeCheckoutUrl) {
          window.open(stripeCheckoutUrl, '_blank');
        }
      },
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({
          queryKey: ['platform-billing-subscription'],
        });
        toast.success(t('Auto top-up config saved'));
      },
      onError: (error) => {
        toast.error(t('Auto top-up config change failed'));
        internalErrorToast();
      },
    });
  },
  useCreatePlanCheckoutSession: () => {
    const navigate = useNavigate();
    return useMutation({
      mutationFn: async (params: CreatePlanCheckoutSessionParams) => {
        const result =
          await platformBillingApi.createPlanCheckoutSession(params);
        if (result.stripeCheckoutUrl) {
          window.open(result.stripeCheckoutUrl, '_blank');
        } else if (result.redirectUrl) {
          navigate(result.redirectUrl);
        }
      },
      onSuccess: () => {
        toast.success(t('Plan change initiated'), {
          duration: 3000,
        });
      },
      onError: (error) => {
        toast.error(t('Plan change failed'), {
          description: t(error.message),
          duration: 3000,
        });
      },
    });
  },
};

export const billingQueries = {
  usePlatformSubscription: (platformId: string) => {
    return useQuery({
      queryKey: billingKeys.platformSubscription(platformId),
      queryFn: platformBillingApi.getSubscriptionInfo,
    });
  },
  useAvailablePlans: () => {
    return useQuery({
      queryKey: ['available-plans'],
      queryFn: platformBillingApi.getAvailablePlans,
    });
  },
};
