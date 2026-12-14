import { t } from 'i18next';
import { Globe, Loader2 } from 'lucide-react';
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

interface PurchaseWebSearchesDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PurchaseWebSearchesDialog({
  isOpen,
  onOpenChange,
}: PurchaseWebSearchesDialogProps) {
  const [searchesToAdd, setSearchesToAdd] = useState(1000);
  const COST_PER_1000_SEARCHES = 10;

  const { mutate: createCheckoutSession, isPending: isCreatingSession } =
    billingMutations.useCreateWebSearchCreditCheckoutSession(() =>
      onOpenChange(false),
    );

  const totalCost = (searchesToAdd / 1000) * COST_PER_1000_SEARCHES;

  const handlePurchase = () => {
    createCheckoutSession({ webSearches: searchesToAdd });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            {t('Purchase Web Searches')}
          </DialogTitle>
          <DialogDescription>
            {t('Add more web searches to your monthly allowance')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex justify-between text-sm font-medium">
              <span>{t('Searches to add')}</span>
              <span className="text-primary font-semibold">
                {t('{searchesToAdd} searches', {
                  searchesToAdd: searchesToAdd.toLocaleString(),
                })}
              </span>
            </div>
            <Slider
              value={[searchesToAdd]}
              onValueChange={(v) => setSearchesToAdd(v[0])}
              min={500}
              max={50000}
              step={500}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t('500')}</span>
              <span>{t('50,000')}</span>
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
                {t('${cost} per 1,000 searches', { cost: COST_PER_1000_SEARCHES })}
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
            disabled={isCreatingSession || searchesToAdd < 500}
          >
            {isCreatingSession ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Globe className="w-4 h-4" />
            )}
            {isCreatingSession ? t('Processing...') : t('Purchase Searches')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
