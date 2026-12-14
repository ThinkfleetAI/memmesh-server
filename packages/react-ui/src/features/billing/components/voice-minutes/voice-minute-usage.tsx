import {
  ApEdition,
  ApFlagId,
  PlatformBillingInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { PhoneCall, Plus } from 'lucide-react';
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

import { PurchaseVoiceMinutesDialog } from './purchase-voice-minutes-dialog';

interface VoiceMinuteUsageProps {
  platformSubscription: PlatformBillingInformation;
}

export function VoiceMinuteUsage({
  platformSubscription,
}: VoiceMinuteUsageProps) {
  const { plan, usage } = platformSubscription;
  const [isPurchaseDialogOpen, setIsPurchaseDialogOpen] = useState(false);

  const minutesUsed = usage.voiceMinutesUsed;
  const minutesLimit = usage.voiceMinutesLimit;
  const minutesRemaining = usage.voiceMinutesRemaining;
  const usagePercent =
    minutesLimit > 0
      ? Math.min(100, Math.round((minutesUsed / minutesLimit) * 100))
      : 0;

  const canBuy = flagsHooks.useFlag<ApEdition>(ApFlagId.CAN_BUY_AI_CREDITS);

  return (
    <Card className="w-full">
      <CardHeader className="border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-lg border">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">{t('Voice Minutes')}</h3>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Manage your voice minute usage and purchase additional minutes',
                )}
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
                {t('Purchase Minutes')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        <div className="p-4 rounded-lg border bg-primary/5 space-y-4">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-primary" />
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="text-sm font-medium text-primary cursor-help">
                  {t('Monthly Allowance')}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {t(
                  'You get {minutes} voice minutes included with your plan each month',
                  {
                    minutes: plan.includedVoiceMinutes.toLocaleString(),
                  },
                )}
              </TooltipContent>
            </Tooltip>
          </div>

          <div className="flex items-baseline justify-between">
            <div className="text-3xl font-bold">
              {minutesRemaining.toLocaleString()}
              <span className="text-sm font-normal text-muted-foreground ml-2">
                {t('minutes remaining')}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {t('{used} of {limit} used this month', {
                used: minutesUsed.toLocaleString(),
                limit: minutesLimit.toLocaleString(),
              })}
            </div>
          </div>

          <Progress value={usagePercent} className="h-2" />
        </div>

        <PurchaseVoiceMinutesDialog
          isOpen={isPurchaseDialogOpen}
          onOpenChange={setIsPurchaseDialogOpen}
        />
      </CardContent>
    </Card>
  );
}
