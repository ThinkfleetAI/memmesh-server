import {
  ApFlagId,
  ChargeableAction,
  ChargeableActionCategory,
  ChargeableActionUnit,
  UpsertChargeableActionRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  AlertCircle,
  CheckCircle2,
  DollarSign,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { chargeableActionApi } from '@/features/billing/lib/chargeable-action-api';
import { flagsHooks } from '@/hooks/flags-hooks';

const CATEGORY_LABELS: Record<ChargeableActionCategory, string> = {
  [ChargeableActionCategory.TELEPHONY]: 'Telephony',
  [ChargeableActionCategory.SMS_COMPLIANCE]: 'SMS Compliance',
  [ChargeableActionCategory.VOICE]: 'Voice',
  [ChargeableActionCategory.AI_INFERENCE]: 'AI Inference',
  [ChargeableActionCategory.LEAD_GEN]: 'Lead Generation',
  [ChargeableActionCategory.EMAIL]: 'Email',
  [ChargeableActionCategory.IDENTITY]: 'Identity',
  [ChargeableActionCategory.PLATFORM]: 'Platform',
  [ChargeableActionCategory.SOCIAL_STUDIO]: 'Social Studio',
};

const UNIT_LABELS: Record<ChargeableActionUnit, string> = {
  [ChargeableActionUnit.ONE_TIME]: 'One-time',
  [ChargeableActionUnit.MONTHLY]: 'Monthly',
  [ChargeableActionUnit.PER_EVENT]: 'Per event',
};

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

function dollarsToCents(dollars: string): number {
  const n = parseFloat(dollars);
  if (isNaN(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function marginPercent(vendorCents: number, retailCents: number): number {
  if (retailCents === 0) return 0;
  return Math.round(((retailCents - vendorCents) / retailCents) * 100);
}

type RowDraft = {
  retailDollars: string;
  vendorDollars: string;
  enabled: boolean;
  // Optional Stripe wiring — super admin can override the env-var defaults
  // by typing a Stripe Price ID / meter event name here.
  stripePriceId: string;
  stripeMeterEventName: string;
  dirty: boolean;
};

export function PricingPage() {
  // Hard gate: the upsert endpoint (chargeable-action.controller.ts:79)
  // already requires `principal.isSuperAdmin`, so a regular platform
  // admin can load the page but every Save hits 403. Match the server
  // contract on the client so non-super-admins see a clear denial
  // instead of silently broken save buttons.
  // `useFlag` is built on useSuspenseQuery, so it resolves synchronously
  // by the time this component renders — no isLoading to destructure.
  const { data: isSuperAdmin } = flagsHooks.useFlag<boolean>(
    ApFlagId.IS_SUPER_ADMIN,
  );

  const queryClient = useQueryClient();

  const { data: actions, isLoading } = useQuery({
    queryKey: ['chargeable-actions'],
    queryFn: () => chargeableActionApi.list(),
    enabled: isSuperAdmin === true,
  });

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});

  useEffect(() => {
    if (!actions) return;
    setDrafts((prev) => {
      const next: Record<string, RowDraft> = { ...prev };
      for (const a of actions) {
        if (!next[a.slug]) {
          next[a.slug] = {
            retailDollars: centsToDollars(a.retailCostCents),
            vendorDollars: centsToDollars(a.vendorCostCents),
            enabled: a.enabled,
            stripePriceId: a.stripePriceId ?? '',
            stripeMeterEventName: a.stripeMeterEventName ?? '',
            dirty: false,
          };
        }
      }
      return next;
    });
  }, [actions]);

  const upsertMutation = useMutation({
    mutationFn: (body: UpsertChargeableActionRequest) =>
      chargeableActionApi.upsert(body),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['chargeable-actions'] });
      setDrafts((prev) => ({
        ...prev,
        [saved.slug]: {
          ...prev[saved.slug],
          dirty: false,
        },
      }));
      toast.success(t('Pricing updated'));
    },
    onError: () => {
      toast.error(t('Failed to update pricing'));
    },
  });

  const grouped = useMemo(() => {
    const m = new Map<ChargeableActionCategory, ChargeableAction[]>();
    for (const a of actions ?? []) {
      if (!m.has(a.category)) m.set(a.category, []);
      m.get(a.category)!.push(a);
    }
    return m;
  }, [actions]);

  const updateDraft = (slug: string, patch: Partial<RowDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [slug]: { ...prev[slug], ...patch, dirty: true },
    }));
  };

  const saveRow = (action: ChargeableAction) => {
    const d = drafts[action.slug];
    if (!d || !d.dirty) return;
    // Trim + treat empty strings as "no override" — the server upsert reads
    // `?? existing` so passing undefined preserves whatever was there.
    const trimmedPriceId = d.stripePriceId.trim();
    const trimmedMeterEventName = d.stripeMeterEventName.trim();
    upsertMutation.mutate({
      slug: action.slug,
      displayName: action.displayName,
      description: action.description ?? undefined,
      category: action.category,
      unit: action.unit,
      vendorCostCents: dollarsToCents(d.vendorDollars),
      retailCostCents: dollarsToCents(d.retailDollars),
      enabled: d.enabled,
      stripePriceId: trimmedPriceId.length > 0 ? trimmedPriceId : undefined,
      stripeMeterEventName:
        trimmedMeterEventName.length > 0 ? trimmedMeterEventName : undefined,
      metadata: action.metadata as Record<string, unknown> | undefined,
    });
  };

  if (isSuperAdmin !== true) {
    return (
      <article className="flex flex-col gap-3 p-6">
        <DashboardPageHeader
          title={t('Pricing')}
          description={t('Manage what the platform charges for billable actions.')}
        />
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 flex items-start gap-3 max-w-2xl">
          <ShieldAlert className="size-5 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-destructive">
              {t('Super admin access required')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'Pricing changes write Stripe-linked records that affect every tenant, so the page is restricted to super admins. If you need a price tweak, ping a super admin.',
              )}
            </p>
          </div>
        </div>
      </article>
    );
  }

  if (isLoading || !actions) {
    return (
      <article className="h-full flex items-center justify-center w-full">
        <LoadingSpinner />
      </article>
    );
  }

  return (
    <>
      <DashboardPageHeader
        title={t('Pricing')}
        description={t(
          'Single source of truth for what the platform charges customers. Cost confirmation modals + Plan Management page read from this table.',
        )}
      />

      <section className="flex flex-col gap-8 w-full">
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="size-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-sm text-muted-foreground">
              {t(
                'Vendor cost is what the underlying provider (Twilio, Stripe, etc) charges us. Retail cost is what we charge the operator. Margin = retail − vendor. Changes apply immediately to all platforms.',
              )}
            </div>
          </div>
        </div>

        {Array.from(grouped.entries()).map(([category, rows]) => (
          <article key={category} className="flex flex-col gap-3">
            <header className="flex items-center gap-2">
              <h2 className="text-base font-semibold">
                {CATEGORY_LABELS[category]}
              </h2>
              <Badge variant="outline" className="text-xs">
                {rows.length}
              </Badge>
            </header>
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('Action')}
                    </th>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('Unit')}
                    </th>
                    <th className="text-right px-3 py-2 font-medium">
                      {t('Vendor cost')}
                    </th>
                    <th className="text-right px-3 py-2 font-medium">
                      {t('Retail cost')}
                    </th>
                    <th className="text-right px-3 py-2 font-medium">
                      {t('Margin')}
                    </th>
                    <th className="text-center px-3 py-2 font-medium">
                      {t('Enabled')}
                    </th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const draft = drafts[row.slug];
                    if (!draft) return null;
                    const retailCents = dollarsToCents(draft.retailDollars);
                    const vendorCents = dollarsToCents(draft.vendorDollars);
                    const margin = marginPercent(vendorCents, retailCents);
                    // Stripe Price ID only makes sense for billable units
                    // that map to a Stripe Price object: subscription items
                    // (monthly) or invoiced line items (one-time).
                    const showStripePriceId =
                      row.unit === ChargeableActionUnit.MONTHLY ||
                      row.unit === ChargeableActionUnit.ONE_TIME;
                    // Meter event names are only for usage-based metered
                    // billing — per-event units.
                    const showMeterEventName =
                      row.unit === ChargeableActionUnit.PER_EVENT;
                    return (
                      <Fragment key={row.slug}>
                        <tr
                          className={`border-t ${
                            draft.dirty ? 'bg-amber-500/5' : ''
                          }`}
                        >
                          <td className="px-3 py-2">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium">
                                {row.displayName}
                              </span>
                              {row.description ? (
                                <span className="text-xs text-muted-foreground line-clamp-2">
                                  {row.description}
                                </span>
                              ) : null}
                              <code className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                {row.slug}
                              </code>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {UNIT_LABELS[row.unit]}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <DollarSign className="size-3 text-muted-foreground" />
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={draft.vendorDollars}
                                onChange={(e) =>
                                  updateDraft(row.slug, {
                                    vendorDollars: e.target.value,
                                  })
                                }
                                className="h-8 w-24 text-right"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <DollarSign className="size-3 text-muted-foreground" />
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={draft.retailDollars}
                                onChange={(e) =>
                                  updateDraft(row.slug, {
                                    retailDollars: e.target.value,
                                  })
                                }
                                className="h-8 w-24 text-right font-medium"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            <span
                              className={
                                margin >= 50
                                  ? 'text-emerald-600'
                                  : margin >= 25
                                    ? 'text-foreground'
                                    : 'text-amber-600'
                              }
                            >
                              {margin}%
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <Switch
                              checked={draft.enabled}
                              onCheckedChange={(checked) =>
                                updateDraft(row.slug, { enabled: checked })
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            {draft.dirty ? (
                              <Button
                                size="sm"
                                onClick={() => saveRow(row)}
                                disabled={upsertMutation.isPending}
                                className="gap-1"
                              >
                                <Save className="size-3" />
                                {t('Save')}
                              </Button>
                            ) : (
                              <CheckCircle2 className="size-4 text-emerald-600 inline" />
                            )}
                          </td>
                        </tr>
                        {showStripePriceId || showMeterEventName ? (
                          <tr
                            className={
                              draft.dirty ? 'bg-amber-500/5' : ''
                            }
                          >
                            <td
                              colSpan={7}
                              className="px-3 pb-3 pt-0 text-xs text-muted-foreground"
                            >
                              <div className="flex flex-wrap items-center gap-3 pl-1">
                                {showStripePriceId ? (
                                  <label className="flex items-center gap-2">
                                    <span className="font-medium text-muted-foreground">
                                      {t('Stripe Price ID')}
                                    </span>
                                    <Input
                                      type="text"
                                      placeholder="price_..."
                                      value={draft.stripePriceId}
                                      onChange={(e) =>
                                        updateDraft(row.slug, {
                                          stripePriceId: e.target.value,
                                        })
                                      }
                                      className="h-7 w-64 font-mono text-xs"
                                    />
                                  </label>
                                ) : null}
                                {showMeterEventName ? (
                                  <label className="flex items-center gap-2">
                                    <span className="font-medium text-muted-foreground">
                                      {t('Stripe meter event name')}
                                    </span>
                                    <Input
                                      type="text"
                                      placeholder="e.g. sms_messages"
                                      value={draft.stripeMeterEventName}
                                      onChange={(e) =>
                                        updateDraft(row.slug, {
                                          stripeMeterEventName: e.target.value,
                                        })
                                      }
                                      className="h-7 w-64 font-mono text-xs"
                                    />
                                  </label>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

PricingPage.displayName = 'PricingPage';
export default PricingPage;
