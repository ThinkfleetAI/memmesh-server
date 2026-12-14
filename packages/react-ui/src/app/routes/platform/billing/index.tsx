import { ApSubscriptionStatus } from '@activepieces/shared';
import {
  ApEdition,
  ApFlagId,
  isNil,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ExternalLink, Wand } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import LockedFeatureGuard from '@/app/components/locked-feature-guard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { LoadingSpinner } from '@/components/ui/spinner';
import { ActiveFlowAddon } from '@/features/billing/components/active-flows-addon';
import { AICreditUsage } from '@/features/billing/components/ai-credits/ai-credit-usage';
import { CurrentBillCard } from '@/features/billing/components/current-bill-card';
import { FeatureStatus } from '@/features/billing/components/features-status';
import { LicenseKey } from '@/features/billing/components/license-key';
import { PlanSelector } from '@/features/billing/components/plan-selector';
import { SubscriptionInfo } from '@/features/billing/components/subscription-info';
import { SmsCreditUsage } from '@/features/billing/components/sms-credits/sms-credit-usage';
import { VoiceMinuteUsage } from '@/features/billing/components/voice-minutes/voice-minute-usage';
import { WebSearchUsage } from '@/features/billing/components/web-searches/web-search-usage';
import {
  billingMutations,
  billingQueries,
} from '@/features/billing/lib/billing-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

export default function Billing() {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);

  return (
    <LockedFeatureGuard
      featureKey="BILLING"
      locked={edition === ApEdition.COMMUNITY}
      lockTitle={t('Unlock Billing Page')}
      lockDescription={t(
        'Upgrade to the Enterprise edition to access billing and usage management.',
      )}
    >
      <BillingPageDetails />
    </LockedFeatureGuard>
  );
}

const BillingPageDetails = () => {
  const { platform } = platformHooks.useCurrentPlatform();

  const {
    data: platformPlanInfo,
    isLoading: isPlatformSubscriptionLoading,
    isError,
  } = billingQueries.usePlatformSubscription(platform.id);
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCommunity = edition === ApEdition.COMMUNITY;
  const { data: lagoEnabled } = flagsHooks.useFlag<boolean>(ApFlagId.LAGO_ENABLED);
  const { mutate: redirectToPortalSession } = billingMutations.usePortalLink();

  // `?refresh=1` signals that lago-front bounced the user back here
  // because their portal JWT expired. In that case we replace THIS
  // tab with a fresh portal URL so the stale tab self-heals (no
  // extra tab opened). Normal /billing visits open in a new tab as
  // usual.
  //
  // LOOP GUARD: if the fresh portal URL ALSO triggers expired_jwt_token,
  // lago-front would bounce back here again, creating a redirect
  // loop. We track refresh hops in sessionStorage and short-circuit
  // to a manual recovery UI after the second hop within 30s.
  const REFRESH_STAMP_KEY = 'lago_portal_refresh_at';
  const REFRESH_GUARD_MS = 30_000;
  const [searchParams] = useSearchParams();
  const isRefresh = searchParams.get('refresh') === '1';
  const isLoopSuspected = (() => {
    if (!isRefresh) return false;
    try {
      const last = Number(sessionStorage.getItem(REFRESH_STAMP_KEY) ?? '0');
      return last > 0 && Date.now() - last < REFRESH_GUARD_MS;
    }
    catch {
      return false;
    }
  })();
  const portalMode = useMemo(
    () => (isRefresh ? ('redirect' as const) : ('newTab' as const)),
    [isRefresh],
  );
  const { mutate: openLagoPortal, isPending: isLagoPortalLoading } =
    billingMutations.useLagoPortalLink(portalMode);

  // Auto-open the Lago portal on mount when Lago is enabled. Each
  // /billing visit generates a fresh URL so tokens are always
  // current. Hooks must come before any early returns.
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (
      lagoEnabled &&
      !autoOpenedRef.current &&
      !isPlatformSubscriptionLoading &&
      !isLoopSuspected
    ) {
      autoOpenedRef.current = true;
      if (isRefresh) {
        try {
          sessionStorage.setItem(REFRESH_STAMP_KEY, String(Date.now()));
        }
        catch {
          // sessionStorage unavailable — proceed without loop guard.
        }
      }
      openLagoPortal();
    }
  }, [
    lagoEnabled,
    isPlatformSubscriptionLoading,
    openLagoPortal,
    isRefresh,
    isLoopSuspected,
  ]);

  const status = platformPlanInfo?.plan?.stripeSubscriptionStatus;
  const isSubscriptionActive =
    ApSubscriptionStatus.ACTIVE === (status as ApSubscriptionStatus);
  const hasStripeCustomer = !isNil(platformPlanInfo?.plan?.stripeCustomerId);
  const hasPlan = !isNil(platformPlanInfo?.plan?.plan);

  if (isPlatformSubscriptionLoading || isNil(platformPlanInfo)) {
    return (
      <article className="h-full flex items-center justify-center w-full">
        <LoadingSpinner />
      </article>
    );
  }

  if (isError) {
    return (
      <article className="h-full flex items-center justify-center w-full">
        {t('Failed to load billing information')}
      </article>
    );
  }

  if (lagoEnabled && !isCommunity) {
    return (
      <>
        <DashboardPageHeader
          title={t('Billing')}
          description={t('Subscriptions and billing are managed in the hosted portal')}
        />
        <section className="flex flex-col w-full gap-6">
          <Card>
            <CardContent className="p-10 flex flex-col items-center text-center gap-4">
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-primary/10">
                <ExternalLink className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-lg font-semibold">
                {isLoopSuspected
                  ? t('Subscription Portal — unable to open automatically')
                  : t('Subscription Portal')}
              </h3>
              <p className="text-sm text-muted-foreground max-w-md">
                {isLoopSuspected
                  ? t(
                      'The portal kept redirecting back here. This usually means the portal session could not be established. Use the button below to try again manually, or contact support if it persists.',
                    )
                  : t(
                      'The portal should have opened in a new tab. If your browser blocked the popup, use the button below.',
                    )}
              </p>
              <Button
                size="lg"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(REFRESH_STAMP_KEY);
                  }
                  catch { /* ignore */ }
                  openLagoPortal();
                }}
                disabled={isLagoPortalLoading}
                className="gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                {t('Open Subscription Portal')}
              </Button>
              <p className="text-xs text-muted-foreground">
                {t('Opens in a new tab')}
              </p>
            </CardContent>
          </Card>

          <LicenseKey platform={platform} />
        </section>
      </>
    );
  }

  return (
    <>
      <DashboardPageHeader
        title={t('Billing')}
        description={t('Manage billing, usage and limits')}
      >
        <div className="flex items-center gap-2">
          {hasStripeCustomer && (
            <Button variant="outline" onClick={() => redirectToPortalSession()}>
              {t('Stripe Billing')}
            </Button>
          )}
        </div>
      </DashboardPageHeader>

      <section className="flex flex-col w-full gap-6">
        {(isSubscriptionActive || hasPlan) && <SubscriptionInfo info={platformPlanInfo} />}

        {!isCommunity ? (
          <>
            <CurrentBillCard />
            <PlanSelector platformSubscription={platformPlanInfo} />
            <ActiveFlowAddon platformSubscription={platformPlanInfo} />
            <AICreditUsage platformSubscription={platformPlanInfo} />
            <WebSearchUsage platformSubscription={platformPlanInfo} />
            <SmsCreditUsage platformSubscription={platformPlanInfo} />
            <VoiceMinuteUsage platformSubscription={platformPlanInfo} />
            <LicenseKey platform={platform} />
          </>
        ) : (
          <Card>
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg border">
                    <Wand className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold">
                      {t('Enabled Features')}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {t(
                        'The following features are currently enabled as part of your platform plan.',
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6 p-6">
              <FeatureStatus platform={platform} />
            </CardContent>
          </Card>
        )}
      </section>
    </>
  );
};
