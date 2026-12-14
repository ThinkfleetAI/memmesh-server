import { ChargeableActionUnit } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { CalendarDays, Receipt } from 'lucide-react';
import { useMemo } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingSpinner } from '@/components/ui/spinner';

import { CurrentBillLineItem, platformBillingApi } from '../lib/api';

/**
 * Operator-facing bill summary for the current month. Reads from the
 * /platform-billing/current-bill endpoint which aggregates voice
 * minutes, phone numbers, A2P fees, AI tokens, etc — priced live from
 * chargeable_action retail costs.
 *
 * Mounted on /platform/setup/billing alongside the existing usage cards.
 */

const CATEGORY_LABELS: Record<string, string> = {
    telephony: 'Telephony',
    sms_compliance: 'SMS Compliance',
    voice: 'Voice',
    ai_inference: 'AI',
    lead_gen: 'Lead Generation',
    email: 'Email',
    identity: 'Identity',
    platform: 'Platform',
};

function formatCents(cents: number): string {
  if (cents < 100) return `${cents}¢`;
  return `$${(cents / 100).toFixed(2)}`;
}

function formatQuantity(line: CurrentBillLineItem): string {
  // Heuristic display per slug — minutes / sends / numbers / etc.
  if (line.slug.includes('voice_minute')) {
    return `${line.quantity.toFixed(2)} min`;
  }
  if (line.slug.includes('sms')) {
    return `${line.quantity} sends`;
  }
  if (line.slug.includes('phone_number')) {
    return `${line.quantity} number${line.quantity === 1 ? '' : 's'}`;
  }
  if (line.slug.includes('campaign_monthly')) {
    return `${line.quantity} campaign${line.quantity === 1 ? '' : 's'}`;
  }
  if (line.slug.includes('brand') || line.slug.includes('campaign_vetting') || line.slug.includes('identity')) {
    return `${line.quantity} this month`;
  }
  if (line.slug.startsWith('usage:') || line.slug === 'ai_credit') {
    return `${Math.round(line.quantity).toLocaleString()} units`;
  }
  return `${line.quantity}`;
}

function formatPeriod(startISO: string, endISO: string): string {
  const start = new Date(startISO);
  const end = new Date(endISO);
  const month = start.toLocaleString('default', { month: 'short' });
  return `${month} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`;
}

export function CurrentBillCard() {
  const { data: bill, isLoading } = useQuery({
    queryKey: ['platform-billing', 'current-bill'],
    queryFn: () => platformBillingApi.getCurrentBill(),
    staleTime: 60_000,
  });

  const grouped = useMemo(() => {
    if (!bill) return new Map<string, CurrentBillLineItem[]>();
    const m = new Map<string, CurrentBillLineItem[]>();
    for (const line of bill.lineItems) {
      if (!m.has(line.category)) m.set(line.category, []);
      m.get(line.category)!.push(line);
    }
    return m;
  }, [bill]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="size-4" />
              {t('This Month\'s Bill')}
            </CardTitle>
            {bill ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                <CalendarDays className="size-3" />
                {formatPeriod(bill.periodStart, bill.periodEnd)}
              </div>
            ) : null}
          </div>
          {bill ? (
            <div className="text-right">
              <div className="text-2xl font-semibold tabular-nums">
                {formatCents(bill.grandTotalCents)}
              </div>
              <div className="text-xs text-muted-foreground">
                {t('estimated total')}
              </div>
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {isLoading || !bill ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        ) : bill.lineItems.length === 0 ? (
          <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            {t('No usage yet this month. Charges will appear here as they accrue.')}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {Array.from(grouped.entries()).map(([category, lines]) => (
              <div key={category} className="rounded-lg border overflow-hidden">
                <div className="bg-muted/30 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  {CATEGORY_LABELS[category] ?? category}
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {lines.map((line) => (
                      <tr key={line.slug} className="border-t first:border-0">
                        <td className="px-3 py-2">
                          <div className="font-medium">{line.displayName}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatQuantity(line)}
                            {line.unitPriceCents > 0
                              ? ` · ${formatCents(line.unitPriceCents)} each`
                              : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {formatCents(line.totalCents)}
                          {line.unit === ChargeableActionUnit.MONTHLY ? (
                            <span className="text-xs text-muted-foreground">
                              /mo
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {(bill.oneTimeTotalCents > 0 && bill.recurringTotalCents > 0) ? (
              <div className="flex items-center justify-end gap-4 text-xs text-muted-foreground pt-1">
                <Badge variant="outline" className="font-mono">
                  {t('One-time')}: {formatCents(bill.oneTimeTotalCents)}
                </Badge>
                <Badge variant="outline" className="font-mono">
                  {t('Recurring')}: {formatCents(bill.recurringTotalCents)}/mo
                </Badge>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t(
                'Charges shown are estimates based on current usage and pricing. Final invoice from Stripe is authoritative.',
              )}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
