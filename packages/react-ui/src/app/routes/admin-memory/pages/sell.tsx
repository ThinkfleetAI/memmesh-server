import {
  Brain,
  BrainPricingModel,
  BrainStatus,
  BrainVisibility,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BadgeDollarSign,
  ExternalLink,
  Plus,
  Store,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { AdminMemoryShell } from '../shell';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  formatCents,
  formatPerCall,
  sellerAccountApi,
  sellerBrainApi,
} from '@/features/brains/lib/seller-api';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { api } from '@/lib/api';

/**
 * The sell side: register a brain, price it, publish it, get paid.
 *
 * The ordering here mirrors the server's rules rather than fighting them — you
 * cannot publish a paid brain until Stripe says you can be paid, so the payout
 * banner sits above everything and the Publish button explains itself when it's
 * disabled.
 */
export default function SellBrainsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const queryClient = useQueryClient();

  const { data: seller } = useQuery({
    queryKey: ['seller-account', projectId],
    queryFn: () => sellerAccountApi.status(projectId),
  });
  const { data: earnings } = useQuery({
    queryKey: ['seller-earnings', projectId],
    queryFn: () => sellerAccountApi.earnings(projectId),
  });
  const { data: brains, refetch } = useQuery({
    queryKey: ['seller-brains', projectId],
    queryFn: () => sellerBrainApi.list(projectId),
  });

  const canReceivePayouts = seller?.canReceivePayouts ?? false;

  const onboard = useMutation({
    mutationFn: () => sellerAccountApi.onboard(projectId),
    onSuccess: (res) => {
      if (res.onboardingUrl) {
        // Stripe's hosted onboarding — we never collect bank details ourselves.
        window.location.href = res.onboardingUrl;
      }
    },
    onError: () => toast.error('Could not start Stripe onboarding'),
  });

  const openDashboard = useMutation({
    mutationFn: () => sellerAccountApi.dashboardLink(projectId),
    onSuccess: ({ url }) => window.open(url, '_blank'),
    onError: () => toast.error('Could not open your Stripe dashboard'),
  });

  return (
    <AdminMemoryShell>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Store className="size-5" />
            Sell brains
          </h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Publish a brain to the catalog and charge for it. Buyers consume it
            over the Mesh Router with a MeshKey; you get paid out monthly, minus
            the platform fee.
          </p>
        </header>

        <PayoutBanner
          canReceivePayouts={canReceivePayouts}
          onboarding={onboard.isPending}
          onOnboard={() => onboard.mutate()}
          onDashboard={() => openDashboard.mutate()}
        />

        {earnings && (
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="Unpaid balance"
              value={formatCents(
                earnings.pendingBalanceCents,
                earnings.currency,
              )}
              hint="Paid out at the next monthly settlement"
            />
            <Stat
              label="This period"
              value={formatCents(
                earnings.currentPeriodGrossCents,
                earnings.currency,
              )}
              hint="Gross, before the platform fee"
            />
            <Stat
              label="Paid to date"
              value={formatCents(earnings.lifetimePaidCents, earnings.currency)}
              hint="Lifetime transfers to your account"
            />
          </div>
        )}

        <NewBrainForm projectId={projectId} onCreated={() => refetch()} />

        <div className="flex flex-col gap-3">
          {(brains?.data ?? []).map((brain) => (
            <SellerBrainRow
              key={brain.id}
              brain={brain}
              projectId={projectId}
              canReceivePayouts={canReceivePayouts}
              onChanged={() => {
                void refetch();
                void queryClient.invalidateQueries({
                  queryKey: ['seller-earnings', projectId],
                });
              }}
            />
          ))}
          {brains?.data.length === 0 && (
            <div className="rounded-lg border border-dashed p-10 text-center">
              <p className="text-sm text-muted-foreground">
                You haven’t registered a brain yet.
              </p>
            </div>
          )}
        </div>
      </div>
    </AdminMemoryShell>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function PayoutBanner({
  canReceivePayouts,
  onboarding,
  onOnboard,
  onDashboard,
}: {
  canReceivePayouts: boolean;
  onboarding: boolean;
  onOnboard: () => void;
  onDashboard: () => void;
}) {
  if (canReceivePayouts) {
    return (
      <div className="flex items-center justify-between rounded-lg border bg-card p-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium">
            <BadgeDollarSign className="size-4 text-green-600" />
            Payouts active
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Stripe will pay your earnings out monthly.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onDashboard}>
          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
          Stripe dashboard
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
      <div className="pr-4">
        <div className="flex items-center gap-2 text-sm font-medium">
          <AlertTriangle className="size-4" />
          Connect a payout account to sell
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Stripe handles identity and bank details — we never see them. You can
          publish free brains without this, but a paid brain needs it.
        </p>
      </div>
      <Button size="sm" loading={onboarding} onClick={onOnboard}>
        Set up payouts
      </Button>
    </div>
  );
}

function NewBrainForm({
  projectId,
  onCreated,
}: {
  projectId: string;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [externalId, setExternalId] = useState('');
  const [domain, setDomain] = useState('');

  const create = useMutation({
    mutationFn: () =>
      sellerBrainApi.create(projectId, {
        name,
        externalId,
        domain: domain || undefined,
        version: '1.0.0',
        visibility: BrainVisibility.PUBLIC,
      }),
    onSuccess: () => {
      setName('');
      setExternalId('');
      setDomain('');
      toast.success('Brain registered as a draft');
      onCreated();
    },
    onError: (err) =>
      toast.error(
        api.isError(err) ? 'Could not register brain' : 'Something went wrong',
      ),
  });

  return (
    <form
      className="flex items-end gap-2 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && externalId.trim()) create.mutate();
      }}
    >
      <div className="flex flex-1 flex-col gap-1">
        <label className="text-xs font-medium">Name</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="SEC EDGAR Company Financials"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <label className="text-xs font-medium">Slug</label>
        <Input
          value={externalId}
          onChange={(e) => setExternalId(e.target.value)}
          placeholder="sec-edgar-financials"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <label className="text-xs font-medium">Domain</label>
        <Input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="finance"
        />
      </div>
      <Button
        type="submit"
        loading={create.isPending}
        disabled={!name.trim() || !externalId.trim()}
      >
        <Plus className="mr-1.5 h-3.5 w-3.5" />
        Register
      </Button>
    </form>
  );
}

function SellerBrainRow({
  brain,
  projectId,
  canReceivePayouts,
  onChanged,
}: {
  brain: Brain;
  projectId: string;
  canReceivePayouts: boolean;
  onChanged: () => void;
}) {
  const [model, setModel] = useState<BrainPricingModel>(brain.pricingModel);
  const [perCall, setPerCall] = useState(
    brain.pricePerCallMicros
      ? String((brain.pricePerCallMicros * 1000) / 1_000_000)
      : '',
  );
  const [monthly, setMonthly] = useState(
    brain.monthlyPriceCents ? String(brain.monthlyPriceCents / 100) : '',
  );

  const perCallUsed =
    model === BrainPricingModel.METERED || model === BrainPricingModel.HYBRID;
  const monthlyUsed =
    model === BrainPricingModel.SUBSCRIPTION ||
    model === BrainPricingModel.HYBRID;

  const savePricing = useMutation({
    mutationFn: () =>
      sellerBrainApi.setPricing(projectId, brain.id, {
        pricingModel: model,
        // The form takes $ per 1,000 calls (what sellers think in); the API
        // takes micro-USD per call.
        pricePerCallMicros: perCallUsed
          ? Math.round((Number(perCall) * 1_000_000) / 1000)
          : undefined,
        monthlyPriceCents: monthlyUsed
          ? Math.round(Number(monthly) * 100)
          : undefined,
      }),
    onSuccess: () => {
      toast.success('Pricing saved');
      onChanged();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save pricing')),
  });

  const publish = useMutation({
    mutationFn: () =>
      sellerBrainApi.update(projectId, brain.id, {
        status: BrainStatus.PUBLISHED,
      }),
    onSuccess: () => {
      toast.success('Brain published to the catalog');
      onChanged();
    },
    // The server refuses to publish a paid brain with no payout account, and an
    // under-specified brain (no provenance/version/domain). Surface its reason.
    onError: (err) => toast.error(errorMessage(err, 'Could not publish')),
  });

  const isPaid = model !== BrainPricingModel.FREE;
  const blockedOnPayouts = isPaid && !canReceivePayouts;
  const isPublished = brain.status === BrainStatus.PUBLISHED;

  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium">{brain.name}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {brain.status}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
            {brain.externalId} · v{brain.version}
            {brain.pricingModel !== BrainPricingModel.FREE &&
              ` · ${formatPerCall(brain.pricePerCallMicros)}`}
          </p>
        </div>
        {!isPublished && (
          <Button
            size="sm"
            loading={publish.isPending}
            disabled={blockedOnPayouts}
            title={
              blockedOnPayouts
                ? 'Set up payouts before publishing a paid brain'
                : undefined
            }
            onClick={() => publish.mutate()}
          >
            Publish
          </Button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-4 items-end gap-3 border-t pt-4">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium">Pricing</label>
          <Select
            value={model}
            onValueChange={(v) => setModel(v as BrainPricingModel)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={BrainPricingModel.FREE}>Free</SelectItem>
              <SelectItem value={BrainPricingModel.METERED}>
                Per call
              </SelectItem>
              <SelectItem value={BrainPricingModel.SUBSCRIPTION}>
                Monthly
              </SelectItem>
              <SelectItem value={BrainPricingModel.HYBRID}>
                Monthly + per call
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium">$ / 1,000 calls</label>
          <Input
            type="number"
            step="0.01"
            min="0"
            disabled={!perCallUsed}
            value={perCallUsed ? perCall : ''}
            onChange={(e) => setPerCall(e.target.value)}
            placeholder={perCallUsed ? '2.00' : '—'}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium">$ / month</label>
          <Input
            type="number"
            step="1"
            min="0"
            disabled={!monthlyUsed}
            value={monthlyUsed ? monthly : ''}
            onChange={(e) => setMonthly(e.target.value)}
            placeholder={monthlyUsed ? '49' : '—'}
          />
        </div>

        <Button
          variant="outline"
          loading={savePricing.isPending}
          onClick={() => savePricing.mutate()}
        >
          Save pricing
        </Button>
      </div>

      {blockedOnPayouts && (
        <p className="mt-3 text-xs text-amber-700 dark:text-amber-500">
          Set up payouts above before publishing a paid brain — otherwise buyers
          would be charged with nowhere to send your earnings.
        </p>
      )}
    </div>
  );
}

/** Prefer the server's message: it explains exactly which publish rule failed. */
function errorMessage(err: unknown, fallback: string): string {
  if (api.isError(err)) {
    const params = (err.response?.data as { params?: { message?: string } })
      ?.params;
    if (params?.message) return params.message;
  }
  return fallback;
}
