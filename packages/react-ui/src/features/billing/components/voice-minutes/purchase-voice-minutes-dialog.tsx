import { t } from 'i18next';
import { Loader2, PhoneCall } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';

import { billingMutations } from '../../lib/billing-hooks';

interface PurchaseVoiceMinutesDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PurchaseVoiceMinutesDialog({
  isOpen,
  onOpenChange,
}: PurchaseVoiceMinutesDialogProps) {
  const [minutesToAdd, setMinutesToAdd] = useState(100);
  const COST_PER_100_MINUTES = 8;

  const { mutate: createCheckoutSession, isPending: isCreatingSession } =
    billingMutations.useCreateVoiceMinuteCheckoutSession(() =>
      onOpenChange(false),
    );

  const totalCost = (minutesToAdd / 100) * COST_PER_100_MINUTES;

  const handlePurchase = () => {
    createCheckoutSession({ voiceMinutes: minutesToAdd });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            {t('Purchase Voice Minutes')}
          </DialogTitle>
          <DialogDescription>
            {t('Add more voice minutes to your monthly allowance')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex justify-between text-sm font-medium">
              <span>{t('Minutes to add')}</span>
              <span className="text-primary font-semibold">
                {t('{minutes} minutes', {
                  minutes: minutesToAdd.toLocaleString(),
                })}
              </span>
            </div>
            <Slider
              value={[minutesToAdd]}
              onValueChange={(v) => setMinutesToAdd(v[0])}
              min={50}
              max={5000}
              step={50}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t('50')}</span>
              <span>{t('5,000')}</span>
            </div>
          </div>

          <div className="rounded-lg border p-4 bg-primary/5 border-primary/30">
            <div className="space-y-3 animate-in fade-in duration-300">
              <div className="flex justify-between items-baseline">
                <span className="text-sm font-semibold">{t('Total Cost')}</span>
                <span className="text-2xl font-bold text-primary">
                  {t('${totalCost}', {
                    totalCost: totalCost.toFixed(2),
                  })}
                </span>
              </div>
              <div className="text-xs text-muted-foreground text-right">
                {t('${cost} per 100 voice minutes', { cost: COST_PER_100_MINUTES })}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isCreatingSession}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={handlePurchase}
            className="gap-2"
            disabled={isCreatingSession || minutesToAdd < 50}
          >
            {isCreatingSession ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PhoneCall className="w-4 h-4" />
            )}
            {isCreatingSession ? t('Processing...') : t('Purchase Minutes')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
