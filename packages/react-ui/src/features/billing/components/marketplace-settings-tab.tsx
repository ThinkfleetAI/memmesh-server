import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { marketplaceSettingsApi } from '@/features/billing/lib/marketplace-settings-api';

/**
 * Marketplace economics — the platform's cut, and the master payout switch.
 *
 * Take rate is stored in basis points; we show it as a percent, because nobody
 * thinks in bps. 20% ⇄ 2000 bps.
 */
export function MarketplaceSettingsTab() {
  const queryClient = useQueryClient();
  const queryKey = ['marketplace-settings'];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => marketplaceSettingsApi.get(),
  });

  const [takeRatePct, setTakeRatePct] = useState('');
  const [minPayoutDollars, setMinPayoutDollars] = useState('');
  const [payoutsEnabled, setPayoutsEnabled] = useState(false);

  useEffect(() => {
    if (!data) return;
    setTakeRatePct((data.takeRateBps / 100).toString());
    setMinPayoutDollars((data.minPayoutCents / 100).toString());
    setPayoutsEnabled(data.payoutsEnabled);
  }, [data]);

  const save = useMutation({
    mutationFn: () =>
      marketplaceSettingsApi.update({
        takeRateBps: Math.round(Number(takeRatePct) * 100),
        minPayoutCents: Math.round(Number(minPayoutDollars) * 100),
        payoutsEnabled,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      toast.success(t('Marketplace settings saved'));
    },
    onError: () => toast.error(t('Could not save marketplace settings')),
  });

  const pct = Number(takeRatePct);
  const invalidRate = !Number.isFinite(pct) || pct < 0 || pct > 100;
  // Show the split on a round number so the effect of the rate is concrete.
  const sellerPct = invalidRate ? 0 : 100 - pct;

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('Marketplace revenue')}</CardTitle>
          <CardDescription>
            {t(
              'The platform’s cut of brain sales, applied at settlement. Changing this affects future settlements only — past payouts keep the rate they were paid at.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">
                {t('Take rate (%)')}
              </label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={takeRatePct}
                onChange={(e) => setTakeRatePct(e.target.value)}
              />
              <span className="text-[11px] text-muted-foreground">
                {invalidRate
                  ? t('Enter a percentage between 0 and 100')
                  : t('On $100 of sales: platform ${fee}, seller ${net}', {
                      fee: pct.toFixed(2),
                      net: sellerPct.toFixed(2),
                    })}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">
                {t('Minimum payout ($)')}
              </label>
              <Input
                type="number"
                step="1"
                min="0"
                value={minPayoutDollars}
                onChange={(e) => setMinPayoutDollars(e.target.value)}
              />
              <span className="text-[11px] text-muted-foreground">
                {t('Balances below this carry forward instead of being paid.')}
              </span>
            </div>
          </div>

          <div className="flex items-start justify-between rounded-md border p-4">
            <div className="pr-4">
              <div className="text-sm font-medium">{t('Payouts enabled')}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t(
                  'When off, earnings are still tracked and attributed to sellers, but no money is transferred. Turn this on only once you have verified the numbers.',
                )}
              </p>
            </div>
            <Switch
              checked={payoutsEnabled}
              onCheckedChange={setPayoutsEnabled}
            />
          </div>

          <div className="flex justify-end">
            <Button
              loading={save.isPending}
              disabled={isLoading || invalidRate}
              onClick={() => save.mutate()}
            >
              {t('Save settings')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
