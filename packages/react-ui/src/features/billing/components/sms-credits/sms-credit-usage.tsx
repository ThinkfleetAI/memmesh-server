import {
  ApEdition,
  ApFlagId,
  PlatformBillingInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';
import { flagsHooks } from '@/hooks/flags-hooks';

import { PurchaseSmsCreditsDialog } from './purchase-sms-credits-dialog';

interface SmsCreditUsageProps {
  platformSubscription: PlatformBillingInformation;
}

export function SmsCreditUsage({ platformSubscription }: SmsCreditUsageProps) {
  const { plan, usage } = platformSubscription;
  const [isPurchaseDialogOpen, setIsPurchaseDialogOpen] = useState(false);

  const creditsUsed = usage.smsCreditsUsed;
  const creditsLimit = usage.smsCreditsLimit;
  const creditsRemaining = usage.smsCreditsRemaining;
  const usagePercent =
    creditsLimit > 0
      ? Math.min(100, Math.round((creditsUsed / creditsLimit) * 100))
      : 0;

  const canBuy = flagsHooks.useFlag<ApEdition>(ApFlagId.CAN_BUY_AI_CREDITS);

  return (
    <Card className="w-full">
      <CardHeader className="border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-lg border">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">{t('SMS Credits')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('Manage your SMS credit usage and purchase additional credits')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canBuy && (
              <Button
                variant="default"
                className="gap-2"
                onClick={() => setIsPurchaseDialogOpen(true)}
              >
                <Plus className="w-4 h-4" />
                {t('Purchase Credits')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        <div className="p-4 rounded-lg border bg-primary/5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-primary" />
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="text-sm font-medium text-primary cursor-help">
                  {t('Monthly Allowance')}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {t('You get {credits} SMS credits included with your plan each month', {
                  credits: plan.includedSmsCredits.toLocaleString(),
                })}
              </TooltipContent>
            </Tooltip>
          </div>

          <div className="flex items-baseline justify-between">
            <div className="text-3xl font-bold">
              {creditsRemaining.toLocaleString()}
              <span className="text-sm font-normal text-muted-foreground ml-2">
                {t('credits remaining')}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {t('{used} of {limit} used this month', {
                used: creditsUsed.toLocaleString(),
                limit: creditsLimit.toLocaleString(),
              })}
            </div>
          </div>

          <Progress value={usagePercent} className="h-2" />
        </div>

        <PurchaseSmsCreditsDialog
          isOpen={isPurchaseDialogOpen}
          onOpenChange={setIsPurchaseDialogOpen}
        />
      </CardContent>
    </Card>
  );
}
