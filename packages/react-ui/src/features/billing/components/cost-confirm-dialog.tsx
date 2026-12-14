import { ChargeableActionUnit } from '@activepieces/shared';
import { t } from 'i18next';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useMemo } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LoadingSpinner } from '@/components/ui/spinner';
import { chargeableActionQueries } from '@/features/billing/lib/chargeable-action-hooks';

/**
 * Reusable pre-action confirmation modal that surfaces what an action
 * will cost before the operator triggers a charge.
 *
 * Usage pattern:
 *   <CostConfirmDialog
 *     open={open}
 *     onOpenChange={setOpen}
 *     title="Submit brand registration?"
 *     items={[
 *       { slug: 'a2p_brand_registration', quantity: 1 },
 *     ]}
 *     onConfirm={() => mutation.mutate(...)}
 *   />
 *
 * Reads pricing from the chargeable_action table — never hardcodes a
 * cost. If a slug is unknown the row is skipped (with a warning),
 * so the modal degrades gracefully if pricing rows are missing.
 */

const UNIT_LABELS: Record<ChargeableActionUnit, string> = {
  [ChargeableActionUnit.ONE_TIME]: 'one-time',
  [ChargeableActionUnit.MONTHLY]: 'monthly',
  [ChargeableActionUnit.PER_EVENT]: 'per event',
};

function formatCents(cents: number): string {
  if (cents < 100) return `${cents}¢`;
  return `$${(cents / 100).toFixed(2)}`;
}

type CostItem = {
  slug: string;
  /** How many of this thing — defaults to 1. Useful for e.g. "5 phone numbers". */
  quantity?: number;
  /** Optional override for what we display, e.g. "(test mode)" suffix. */
  noteSuffix?: string;
};

type CostConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  items: CostItem[];
  /** Footer note shown above the buttons. */
  footnote?: string;
  /** Called when operator clicks Confirm. Modal stays open until parent
   *  closes via onOpenChange — so caller can show a loading spinner
   *  here while the mutation runs. */
  onConfirm: () => void;
  isConfirming?: boolean;
  confirmLabel?: string;
};

export function CostConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  items,
  footnote,
  onConfirm,
  isConfirming,
  confirmLabel,
}: CostConfirmDialogProps) {
  const { data: actions, isLoading } = chargeableActionQueries.useList();

  const lineItems = useMemo(() => {
    if (!actions) return [];
    return items
      .map((item) => {
        const action = actions.find((a) => a.slug === item.slug);
        if (!action) {
          // Don't surface unknown slugs in the UI — log + skip. This
          // prevents a missing seed row from confusing the operator.
          // eslint-disable-next-line no-console
          console.warn('[CostConfirmDialog] Unknown chargeable slug:', item.slug);
          return null;
        }
        const qty = item.quantity ?? 1;
        const subtotalCents = action.retailCostCents * qty;
        return {
          slug: action.slug,
          displayName: action.displayName,
          unit: action.unit as ChargeableActionUnit,
          unitLabel: UNIT_LABELS[action.unit as ChargeableActionUnit],
          quantity: qty,
          unitPriceCents: action.retailCostCents,
          subtotalCents,
          noteSuffix: item.noteSuffix,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [actions, items]);

  const oneTimeCents = lineItems
    .filter((i) => i.unit === ChargeableActionUnit.ONE_TIME || i.unit === ChargeableActionUnit.PER_EVENT)
    .reduce((sum, i) => sum + i.subtotalCents, 0);
  const monthlyCents = lineItems
    .filter((i) => i.unit === ChargeableActionUnit.MONTHLY)
    .reduce((sum, i) => sum + i.subtotalCents, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        ) : lineItems.length === 0 ? (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
            <AlertCircle className="size-3.5 text-amber-600 mt-0.5 shrink-0" />
            <span className="text-muted-foreground">
              {t(
                'No pricing information found for this action. Proceeding without a cost preview.',
              )}
            </span>
          </div>
        ) : (
          <div className="rounded-lg border">
            <table className="w-full text-sm">
              <tbody>
                {lineItems.map((line) => (
                  <tr key={line.slug} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="font-medium">{line.displayName}</div>
                      <div className="text-xs text-muted-foreground">
                        {line.quantity > 1
                          ? `${formatCents(line.unitPriceCents)} × ${line.quantity}`
                          : line.unitLabel}
                        {line.noteSuffix ? ` · ${line.noteSuffix}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">
                      {formatCents(line.subtotalCents)}
                      {line.unit === ChargeableActionUnit.MONTHLY ? (
                        <span className="text-xs text-muted-foreground">
                          /mo
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {oneTimeCents > 0 && monthlyCents > 0 ? (
                  <>
                    <tr className="border-t bg-muted/20">
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {t('Charged today')}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">
                        {formatCents(oneTimeCents)}
                      </td>
                    </tr>
                    <tr className="bg-muted/20">
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {t('Recurring')}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">
                        {formatCents(monthlyCents)}
                        <span className="text-xs text-muted-foreground">
                          /mo
                        </span>
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr className="border-t bg-muted/20">
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {monthlyCents > 0 ? t('Total monthly') : t('Total today')}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {formatCents(oneTimeCents + monthlyCents)}
                      {monthlyCents > 0 ? (
                        <span className="text-xs text-muted-foreground">
                          /mo
                        </span>
                      ) : null}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {footnote ? (
          <p className="text-xs text-muted-foreground">{footnote}</p>
        ) : null}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isConfirming}
          >
            {t('Cancel')}
          </Button>
          <Button onClick={onConfirm} disabled={isConfirming}>
            {isConfirming ? (
              <Loader2 className="size-4 mr-2 animate-spin" />
            ) : null}
            {confirmLabel ?? t('Confirm and submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
