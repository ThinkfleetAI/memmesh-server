import {
  ApFlagId,
  isNil,
  PlatformBillingInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Check, Loader2, MessageCircle } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  billingMutations,
  billingQueries,
} from '@/features/billing/lib/billing-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';

const FEATURE_PILLS: {
  key: string;
  label: string;
}[] = [
  { key: 'knowledgeBaseEnabled', label: 'Knowledge Base' },
  { key: 'mcpEnabled', label: 'MCP' },
  { key: 'agentsEnabled', label: 'Agents' },
  { key: 'chatbotsEnabled', label: 'Chatbots' },
  { key: 'analyticsEnabled', label: 'Analytics' },
  { key: 'ssoEnabled', label: 'SSO' },
  { key: 'customDomainsEnabled', label: 'Custom Domains' },
  { key: 'auditLogEnabled', label: 'Audit Logs' },
];

type PlanSelectorProps = {
  platformSubscription: PlatformBillingInformation;
};

export const PlanSelector = ({ platformSubscription }: PlanSelectorProps) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>(
    'monthly',
  );
  const { data: plans, isLoading } = billingQueries.useAvailablePlans();
  const { mutate: checkout, isPending } =
    billingMutations.useCreatePlanCheckoutSession();

  const currentPlanName = platformSubscription.plan.plan;
  const { data: stripeEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.STRIPE_ENABLED,
  );

  if (isLoading || isNil(plans)) {
    return null;
  }

  if (plans.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="border-b py-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">{t('Available Plans')}</h3>
            <p className="text-xs text-muted-foreground">
              {t('Choose the plan that fits your needs')}
            </p>
          </div>
          <div className="flex border rounded-lg overflow-hidden">
            <button
              className={cn(
                'text-xs px-2.5 py-1 transition-colors',
                billingCycle === 'monthly'
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
              onClick={() => setBillingCycle('monthly')}
            >
              {t('Monthly')}
            </button>
            <button
              className={cn(
                'text-xs px-2.5 py-1 transition-colors',
                billingCycle === 'yearly'
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
              onClick={() => setBillingCycle('yearly')}
            >
              {t('Yearly')}
            </button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {plans.map((plan) => {
            const isCurrent =
              !isNil(currentPlanName) &&
              currentPlanName.toLowerCase() === plan.name.toLowerCase();
            const price =
              billingCycle === 'monthly'
                ? plan.monthlyPrice
                : plan.yearlyPrice;

            const enabledFeatures = FEATURE_PILLS.filter(
              ({ key }) => (plan as Record<string, unknown>)[key] === true,
            );

            return (
              <div
                key={plan.id}
                className={cn(
                  'rounded-lg border p-4 flex flex-col gap-3',
                  isCurrent
                    ? 'border-primary bg-primary/5'
                    : 'border-border',
                )}
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">{plan.name}</h4>
                  {isCurrent && (
                    <Badge variant="default" className="text-[10px] px-1.5 py-0">
                      {t('Current')}
                    </Badge>
                  )}
                </div>

                {plan.contactUsForPricing ? (
                  <div className="text-lg font-semibold text-muted-foreground">
                    {t('Custom')}
                  </div>
                ) : (
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold">
                      {!isNil(price) ? `$${price}` : t('Free')}
                    </span>
                    {!isNil(price) && (
                      <span className="text-xs text-muted-foreground">
                        /{billingCycle === 'monthly' ? t('mo') : t('yr')}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex-1 space-y-1 text-xs text-muted-foreground">
                  {!isNil(plan.activeFlowsLimit) && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.activeFlowsLimit} {t('active flows')}
                      </span>
                    </div>
                  )}
                  {plan.includedAiCredits > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.includedAiCredits.toLocaleString()}{' '}
                        {t('AI credits')}
                      </span>
                    </div>
                  )}
                  {plan.includedWebSearches > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.includedWebSearches.toLocaleString()}{' '}
                        {t('web searches')}
                      </span>
                    </div>
                  )}
                  {!isNil(plan.agentsLimit) && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.agentsLimit} {t('agents')}
                      </span>
                    </div>
                  )}
                  {!isNil(plan.chatbotsLimit) && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.chatbotsLimit} {t('chatbots')}
                      </span>
                    </div>
                  )}
                  {!isNil(plan.usersLimit) && (
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-primary shrink-0" />
                      <span>
                        {plan.usersLimit} {t('users')}
                      </span>
                    </div>
                  )}
                </div>

                {enabledFeatures.length > 0 && (
                  <div className="flex flex-wrap gap-1 border-t pt-2">
                    {enabledFeatures.map(({ key, label }) => (
                      <Badge
                        key={key}
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 font-normal"
                      >
                        {t(label)}
                      </Badge>
                    ))}
                  </div>
                )}

                {plan.featuresDescription && (
                  <p className="text-[10px] text-muted-foreground leading-tight">
                    {plan.featuresDescription}
                  </p>
                )}

                <div className="mt-auto">
                  {isCurrent ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      disabled
                    >
                      {t('Current Plan')}
                    </Button>
                  ) : plan.contactUsForPricing ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      asChild
                    >
                      <a
                        href="https://www.thinkfleet.ai/contact"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                        {t('Contact Us')}
                      </a>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      disabled={isPending || stripeEnabled === false}
                      onClick={() =>
                        checkout({
                          planDefinitionId: plan.id,
                          billingCycle,
                        })
                      }
                    >
                      {isPending ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : null}
                      {isNil(currentPlanName)
                        ? t('Subscribe')
                        : t('Switch Plan')}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
