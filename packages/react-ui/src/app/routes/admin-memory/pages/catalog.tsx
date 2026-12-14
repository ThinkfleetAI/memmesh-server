import { BrainPricingModel, CatalogBrain } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BadgeCheck, Copy, Search, ShoppingCart, Store } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { AdminMemoryShell } from '../shell';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  brainCatalogApi,
  brainMcpUrl,
} from '@/features/brains/lib/brain-catalog-api';
import { brainPurchaseApi } from '@/features/brains/lib/seller-api';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { api } from '@/lib/api';

/** Prefer the server's message — it explains why checkout was refused. */
function checkoutError(err: unknown): string {
  if (api.isError(err)) {
    const params = (err.response?.data as { params?: { message?: string } })
      ?.params;
    if (params?.message) return params.message;
  }
  return 'Could not start checkout';
}

/** What this brain costs, in the units a buyer thinks in. */
function priceLabel(brain: CatalogBrain): string {
  const perCall = brain.pricePerCallMicros
    ? `$${((brain.pricePerCallMicros * 1000) / 1_000_000).toFixed(
        2,
      )} / 1k calls`
    : null;
  const monthly = brain.monthlyPriceCents
    ? `$${(brain.monthlyPriceCents / 100).toFixed(0)} / mo`
    : null;

  switch (brain.pricingModel) {
    case BrainPricingModel.FREE:
      return 'Free';
    case BrainPricingModel.METERED:
      return perCall ?? 'Metered';
    case BrainPricingModel.SUBSCRIPTION:
      return monthly ?? 'Subscription';
    case BrainPricingModel.HYBRID:
      return [monthly, perCall].filter(Boolean).join(' + ');
    default:
      return 'Free';
  }
}

/**
 * The buy side of the marketplace: browse every published brain, and get the
 * MCP URL to point an agent at. Consumption needs a MeshKey (see the Mesh Keys
 * page); a paid brain additionally needs its entitlement on your plan.
 */
export default function BrainCatalogPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['brain-catalog', query],
    queryFn: () => brainCatalogApi.list(query ? { search: query } : {}),
  });

  // What we already own, so a paid brain shows "Purchased" instead of "Buy".
  const { data: purchases, refetch: refetchPurchases } = useQuery({
    queryKey: ['my-purchases', projectId],
    queryFn: () => brainPurchaseApi.mine(projectId),
  });

  const ownedBrainIds = new Set(
    (purchases?.subscriptions ?? [])
      .filter((s) => s.active)
      .map((s) => s.brainId),
  );

  const buy = useMutation({
    mutationFn: (brainId: string) =>
      brainPurchaseApi.checkout(projectId, brainId),
    onSuccess: (res) => {
      if (res.checkoutUrl) {
        // Off to Stripe. Access is granted by the webhook when payment clears,
        // not here — so we don't optimistically mark it owned.
        window.location.href = res.checkoutUrl;
        return;
      }
      if (res.alreadyEntitled) {
        toast.success('You already have access to this brain');
        void refetchPurchases();
      }
    },
    onError: (err) => toast.error(checkoutError(err)),
  });

  const brains = data?.data ?? [];

  const copyUrl = (brain: CatalogBrain) => {
    void navigator.clipboard.writeText(brainMcpUrl(brain.id));
    toast.success('MCP endpoint copied');
  };

  return (
    <AdminMemoryShell>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Store className="size-5" />
            Brain catalog
          </h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Published brains you can consume over the Mesh Router. Point any MCP
            client at a brain&apos;s endpoint and authenticate with a MeshKey.
            Free brains need only a key; metered brains also need their
            entitlement on your plan.
          </p>
        </header>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Input
            placeholder="Search by name or slug…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit" variant="outline">
            <Search className="mr-1.5 h-3.5 w-3.5" />
            Search
          </Button>
        </form>

        {isLoading && (
          <p className="text-sm text-muted-foreground">Loading catalog…</p>
        )}

        {!isLoading && brains.length === 0 && (
          <div className="rounded-lg border border-dashed p-10 text-center">
            <p className="text-sm text-muted-foreground">
              {query
                ? `No published brains match “${query}”.`
                : 'No brains have been published yet.'}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {brains.map((brain) => (
            <div key={brain.id} className="rounded-lg border bg-card p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{brain.name}</span>
                    {brain.rightsAttested && (
                      <BadgeCheck
                        className="size-4 text-green-600"
                        aria-label="Rights attested"
                      />
                    )}
                    <span
                      className={
                        brain.paid
                          ? 'rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900'
                          : 'rounded bg-green-100 px-1.5 py-0.5 text-[11px] font-medium text-green-900'
                      }
                    >
                      {priceLabel(brain)}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {brain.externalId} · v{brain.version}
                    {brain.domain ? ` · ${brain.domain}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {brain.paid && !ownedBrainIds.has(brain.id) && (
                    <Button
                      size="sm"
                      loading={buy.isPending && buy.variables === brain.id}
                      onClick={() => buy.mutate(brain.id)}
                    >
                      <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
                      Buy
                    </Button>
                  )}
                  {brain.paid && ownedBrainIds.has(brain.id) && (
                    <span className="rounded bg-green-100 px-2 py-1 text-xs font-medium text-green-900">
                      Purchased
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyUrl(brain)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy MCP URL
                  </Button>
                </div>
              </div>

              {brain.card?.coverage && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {brain.card.coverage.subjects?.toLocaleString()} subjects ·{' '}
                  {brain.card.coverage.facts?.toLocaleString()} facts
                  {brain.card.coverage.reasoning?.total
                    ? ` · ${brain.card.coverage.reasoning.total.toLocaleString()} reasoning`
                    : ''}{' '}
                  · fresh {brain.card.coverage.freshness}
                </p>
              )}

              {(brain.card?.provenance ?? []).length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Sources:{' '}
                  {brain.card?.provenance
                    ?.map((p) => `${p.source} (${p.license})`)
                    .join(', ')}
                </p>
              )}

              {brain.paid && brain.entitlementCode && (
                <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                  Requires entitlement: {brain.entitlementCode}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </AdminMemoryShell>
  );
}
