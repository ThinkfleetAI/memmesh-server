import { ApEdition, ApFlagId } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Building2,
  Check,
  Copy,
  KeyRound,
  Laptop,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';

import { flagsHooks } from '@/hooks/flags-hooks';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { IssueKeyDialog } from '@/features/license-admin/components/issue-key-dialog';
import { SyncFromBillingDialog } from '@/features/license-admin/components/sync-from-billing-dialog';
import {
  licenseAdminApi,
  type PlatformLicenseState,
  type LicenseKeySummary,
} from '@/features/license-admin/lib/license-admin-api';

/**
 * Super-admin License Management.
 *
 * Two tabs:
 *   - License Keys — opaque tokens for desktop / self-host engines.
 *     Customer pastes the raw key into their engine config; engine
 *     trades it for a short-lived JWT at /license/validate-key.
 *   - Platform Plans — per-tenant claims for the multi-tenant SaaS.
 *     Source of truth read by the engine in MEMORY_LICENSE_MODE=tenant_table.
 *
 * Both surfaces gate writes by the engine's Save handler. The
 * isolation comes from the engine's fail-closed platform_id check;
 * this page is just the operator's lever.
 */
export default function LicenseAdminPage() {
  // License Keys + Platform Plans tabs are SaaS-operator surfaces — they
  // manage other tenants' subscriptions and exist only when ThinkFleet itself
  // runs the deployment. On-prem (COMMUNITY / ENTERPRISE editions) admins
  // mint codes for their own install but never need to look up other
  // customers' keys or sync billing.
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isSaasOperator =
    edition === ApEdition.CLOUD || edition === ApEdition.FLOBYTE;

  return (
    <div className="container mx-auto py-6 px-4 max-w-6xl">
      <DashboardPageHeader
        title={t('Licenses')}
        description={t(
          isSaasOperator
            ? 'Issue, manage, and revoke engine licenses. License keys gate desktop + self-host installs; platform plans gate per-tenant SaaS limits.'
            : 'Generate activation codes for engine installs in your organization.',
        )}
      />
      <Tabs defaultValue="register" className="mt-6">
        <TabsList>
          <TabsTrigger value="register" className="gap-1.5">
            <Laptop className="size-3.5" />
            {t('Register Device')}
          </TabsTrigger>
          {isSaasOperator && (
            <>
              <TabsTrigger value="keys" className="gap-1.5">
                <KeyRound className="size-3.5" />
                {t('License Keys')}
              </TabsTrigger>
              <TabsTrigger value="platforms" className="gap-1.5">
                <Building2 className="size-3.5" />
                {t('Platform Plans')}
              </TabsTrigger>
            </>
          )}
        </TabsList>
        <TabsContent value="register" className="mt-4">
          <RegisterDeviceTab />
        </TabsContent>
        {isSaasOperator && (
          <>
            <TabsContent value="keys" className="mt-4">
              <LicenseKeysTab />
            </TabsContent>
            <TabsContent value="platforms" className="mt-4">
              <PlatformsTab />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

function LicenseKeysTab() {
  const queryClient = useQueryClient();
  const [customerId, setCustomerId] = useState('');
  const [searched, setSearched] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);

  const keys = useQuery({
    queryKey: ['license-keys', searched],
    queryFn: () => licenseAdminApi.listKeys(searched),
    enabled: searched.length > 0,
  });

  const revoke = useMutation({
    mutationFn: (id: string) => licenseAdminApi.revokeKey(id),
    onSuccess: () => {
      toast.success(t('License revoked') as string);
      queryClient.invalidateQueries({ queryKey: ['license-keys', searched] });
    },
    onError: () => toast.error(t('Failed to revoke') as string),
  });

  const handleSearch = () => {
    setSearched(customerId.trim());
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">
            {t('Look up keys for a customer')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-2">
            <div className="flex-1 flex flex-col gap-1.5">
              <Label className="text-xs">{t('Customer ID')}</Label>
              <Input
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                placeholder="cust_abc"
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="font-mono"
              />
            </div>
            <Button onClick={handleSearch} disabled={!customerId.trim()}>
              {t('Search')}
            </Button>
            <Button variant="outline" onClick={() => setIssueOpen(true)}>
              <Plus className="size-3.5" /> {t('Issue new key')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {searched && (
        <div className="flex flex-col gap-2">
          {keys.isLoading ? (
            <>
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </>
          ) : !keys.data || keys.data.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-sm text-muted-foreground text-center">
                {t('No keys issued for this customer yet.')}
              </CardContent>
            </Card>
          ) : (
            keys.data.map((k) => (
              <KeyRow
                key={k.id}
                row={k}
                onRevoke={() => {
                  if (
                    window.confirm(
                      t(
                        'Revoke this key? The engine continues working with its current JWT until the next refresh (~30 min).',
                      ) as string,
                    )
                  ) {
                    revoke.mutate(k.id);
                  }
                }}
              />
            ))
          )}
        </div>
      )}

      <IssueKeyDialog
        open={issueOpen}
        onOpenChange={setIssueOpen}
        onIssued={() => {
          if (searched) {
            queryClient.invalidateQueries({
              queryKey: ['license-keys', searched],
            });
          }
        }}
      />
    </div>
  );
}

function KeyRow({
  row,
  onRevoke,
}: {
  row: LicenseKeySummary;
  onRevoke: () => void;
}) {
  const revoked = !!row.revokedAt;
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm">{row.keyPreview}…</span>
              <Badge variant="outline">{row.planTier}</Badge>
              <Badge variant="outline">{row.environment}</Badge>
              {revoked && (
                <Badge variant="destructive">{t('Revoked')}</Badge>
              )}
              {row.label && (
                <span className="text-xs text-muted-foreground">
                  · {row.label}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                {t('Cap')}: {row.memoryCap.toLocaleString()}
              </span>
              <span>
                {t('Customer')}: <span className="font-mono">{row.customerId}</span>
              </span>
              <span>
                {t('Created')}: {new Date(row.created).toLocaleDateString()}
              </span>
              {row.lastUsedAt && (
                <span>
                  {t('Last used')}:{' '}
                  {new Date(row.lastUsedAt).toLocaleString()}
                </span>
              )}
            </div>
            {row.features.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {row.features.map((f) => (
                  <Badge key={f} variant="outline" className="text-xs">
                    {f}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          {!revoked && (
            <Button variant="outline" size="sm" onClick={onRevoke}>
              <ShieldOff className="size-3.5" /> {t('Revoke')}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function PlatformsTab() {
  const queryClient = useQueryClient();
  const [syncingPlatformId, setSyncingPlatformId] = useState<string | null>(
    null,
  );
  const [newPlatformId, setNewPlatformId] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const platforms = useQuery({
    queryKey: ['license-platforms'],
    queryFn: () => licenseAdminApi.listPlatforms(),
  });

  const revoke = useMutation({
    mutationFn: (platformId: string) =>
      licenseAdminApi.revokePlatform(platformId),
    onSuccess: () => {
      toast.success(t('Platform license revoked') as string);
      queryClient.invalidateQueries({ queryKey: ['license-platforms'] });
    },
  });

  const restore = useMutation({
    mutationFn: (platformId: string) =>
      licenseAdminApi.restorePlatform(platformId),
    onSuccess: () => {
      toast.success(t('Platform license restored') as string);
      queryClient.invalidateQueries({ queryKey: ['license-platforms'] });
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-muted/30">
        <CardContent className="pt-5 text-sm text-muted-foreground">
          <div className="font-medium text-foreground mb-1">
            {t('Plan, cap, and features are sourced from billing.thinkfleet.ai')}
          </div>
          {t(
            'This page is the cache the Rust engine reads when MEMORY_LICENSE_MODE=tenant_table. To change a platform\'s plan or cap, update the subscription in billing and click Sync. Manual editing has been removed — billing is the single source of truth.',
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end items-center gap-2">
        {addOpen ? (
          <>
            <Input
              value={newPlatformId}
              onChange={(e) => setNewPlatformId(e.target.value)}
              placeholder="Platform ID (21 chars)"
              className="w-72 font-mono"
            />
            <Button
              onClick={() => {
                if (newPlatformId.trim().length >= 8) {
                  setSyncingPlatformId(newPlatformId.trim());
                  setAddOpen(false);
                  setNewPlatformId('');
                }
              }}
              disabled={newPlatformId.trim().length < 8}
            >
              <RefreshCw className="size-3.5" /> {t('Sync')}
            </Button>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              {t('Cancel')}
            </Button>
          </>
        ) : (
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="size-3.5" /> {t('Add platform from billing')}
          </Button>
        )}
      </div>

      {platforms.isLoading ? (
        <>
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </>
      ) : !platforms.data || platforms.data.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground text-center">
            {t(
              'No platforms synced yet. Click "Add platform from billing" to pull claims from Lago.',
            )}
          </CardContent>
        </Card>
      ) : (
        platforms.data.map((p) => (
          <PlatformRow
            key={p.platformId}
            row={p}
            onSync={() => setSyncingPlatformId(p.platformId)}
            onRevoke={() => revoke.mutate(p.platformId)}
            onRestore={() => restore.mutate(p.platformId)}
          />
        ))
      )}

      <SyncFromBillingDialog
        open={!!syncingPlatformId}
        onOpenChange={(open) => {
          if (!open) setSyncingPlatformId(null);
        }}
        platformId={syncingPlatformId ?? ''}
        onSynced={() =>
          queryClient.invalidateQueries({ queryKey: ['license-platforms'] })
        }
      />
    </div>
  );
}

// Engine treats Number.MAX_SAFE_INTEGER as "unlimited" — that's the i64::MAX
// sentinel the gRPC contract checks. We default the form to a high but
// human-readable cap (100M rows) and expose an "Unlimited" toggle.
const DEFAULT_ENTERPRISE_CAP = 100_000_000;
const UNLIMITED_CAP = Number.MAX_SAFE_INTEGER;

function RegisterDeviceTab() {
  const [generated, setGenerated] = useState<{
    code: string;
    expiresAt: string;
    intendedPlanTier: string;
    intendedEnvironment: string;
    intendedMemoryCap: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  // Plan tier is locked to enterprise — this form is for issuing on-device
  // / self-host codes to enterprise customers. The server still validates
  // the tier server-side via the super-admin override path.
  const planTier = 'enterprise';
  const [environment, setEnvironment] = useState<
    'desktop' | 'self_host_saas' | 'thinkfleet_saas'
  >('desktop');
  const [unlimited, setUnlimited] = useState<boolean>(true);
  const [memoryCap, setMemoryCap] = useState<number>(DEFAULT_ENTERPRISE_CAP);
  const [label, setLabel] = useState<string>('');

  const effectiveCap = unlimited ? UNLIMITED_CAP : memoryCap;

  const mint = useMutation({
    mutationFn: () =>
      licenseAdminApi.mintActivationCode({
        intendedPlanTier: planTier,
        intendedEnvironment: environment,
        intendedMemoryCap: effectiveCap,
        intendedLabel: label.trim() || undefined,
        ttlMinutes: 10,
      }),
    onSuccess: (res) => {
      setGenerated(res);
      setCopied(false);
    },
    onError: (err) => {
      toast.error(
        ((err as Error)?.message ?? t('Failed to generate code')) as string,
      );
    },
  });

  const copy = () => {
    if (!generated) return;
    navigator.clipboard.writeText(generated.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-muted/30">
        <CardContent className="pt-5 text-sm text-muted-foreground">
          <div className="font-medium text-foreground mb-1">
            {t('Register an enterprise self-host or desktop install')}
          </div>
          {t(
            'Generates a one-time activation code (10-min TTL) that the engine install will exchange for a long-lived Enterprise license key bound to its device fingerprint. The plan is fixed to Enterprise — for SaaS customers on a Memory plan, license keys auto-issue from the Lago subscription instead.',
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">
            {t('Generate activation code')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Environment')}</Label>
              <select
                value={environment}
                onChange={(e) =>
                  setEnvironment(
                    e.target.value as
                      | 'desktop'
                      | 'self_host_saas'
                      | 'thinkfleet_saas',
                  )
                }
                className="h-9 rounded-md border bg-background px-3 text-sm font-mono"
              >
                <option value="desktop">desktop</option>
                <option value="self_host_saas">self_host_saas</option>
                <option value="thinkfleet_saas">thinkfleet_saas</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs flex items-center justify-between">
                <span>{t('Memory cap (rows)')}</span>
                <label className="text-xs font-normal flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unlimited}
                    onChange={(e) => setUnlimited(e.target.checked)}
                  />
                  {t('Unlimited')}
                </label>
              </Label>
              <Input
                type="number"
                value={unlimited ? '' : memoryCap}
                onChange={(e) => setMemoryCap(Number(e.target.value))}
                min={1}
                disabled={unlimited}
                placeholder={unlimited ? t('Unlimited') as string : undefined}
              />
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label className="text-xs">{t('Label (optional)')}</Label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="my-laptop, prod-cluster-east, etc."
              />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Button
              onClick={() => mint.mutate()}
              disabled={mint.isPending}
            >
              <Plus className="size-3.5" />
              {mint.isPending
                ? t('Generating...')
                : t('Generate activation code')}
            </Button>
            <Badge variant="outline" className="font-mono">
              {t('plan')}: enterprise
            </Badge>
          </div>
        </CardContent>
      </Card>

      {generated && (
        <Card className="border-emerald-300 dark:border-emerald-700">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-600" />
              {t('Activation code ready')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 mb-3">
              <div className="font-mono text-2xl tracking-widest bg-background border rounded-md px-4 py-3 flex-1 text-center select-all">
                {generated.code}
              </div>
              <Button variant="outline" onClick={copy}>
                {copied ? (
                  <>
                    <Check className="size-3.5" /> {t('Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" /> {t('Copy')}
                  </>
                )}
              </Button>
            </div>
            <div className="text-xs text-muted-foreground space-y-1">
              <div>
                {t('Expires')}:{' '}
                <span className="font-medium text-foreground">
                  {new Date(generated.expiresAt).toLocaleString()}
                </span>
                <span className="ml-2">({t('single use')})</span>
              </div>
              <div>
                {t('Will issue')}:{' '}
                <Badge variant="outline" className="ml-1">
                  {generated.intendedPlanTier}
                </Badge>{' '}
                <Badge variant="outline">
                  {generated.intendedEnvironment}
                </Badge>{' '}
                <span>
                  {t('cap')}:{' '}
                  {generated.intendedMemoryCap >= UNLIMITED_CAP
                    ? t('Unlimited')
                    : generated.intendedMemoryCap.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="mt-4 rounded-md bg-muted/50 p-3 text-xs">
              <div className="font-medium mb-1.5">
                {t('Redeem on your install')}:
              </div>
              <pre className="font-mono whitespace-pre-wrap break-all">
{`thinkfleet-memory register \\
  --code ${generated.code} \\
  --name "my-device"`}
              </pre>
              <div className="mt-2 text-muted-foreground">
                {t(
                  'Or POST directly to /v1/license/register with { code, deviceFingerprint, deviceName }.',
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PlatformRow({
  row,
  onSync,
  onRevoke,
  onRestore,
}: {
  row: PlatformLicenseState;
  onSync: () => void;
  onRevoke: () => void;
  onRestore: () => void;
}) {
  const revoked = !!row.revokedAt;
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm">{row.platformId}</span>
              <Badge variant="outline">{row.planTier}</Badge>
              {revoked ? (
                <Badge variant="destructive">{t('Revoked')}</Badge>
              ) : (
                <Badge variant="default" className="gap-1">
                  <ShieldCheck className="size-3" />
                  {t('Active')}
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                {t('Cap')}: {row.memoryCap.toLocaleString()}
              </span>
              {row.expiresAt && (
                <span>
                  {t('Expires')}: {new Date(row.expiresAt).toLocaleString()}
                </span>
              )}
              <span>
                {t('Updated')}: {new Date(row.updated).toLocaleString()}
              </span>
            </div>
            {row.features.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {row.features.map((f) => (
                  <Badge key={f} variant="outline" className="text-xs">
                    {f}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onSync}>
              <RefreshCw className="size-3.5" /> {t('Sync')}
            </Button>
            {revoked ? (
              <Button variant="outline" size="sm" onClick={onRestore}>
                <RefreshCw className="size-3.5" /> {t('Restore')}
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={onRevoke}>
                <ShieldOff className="size-3.5" /> {t('Revoke')}
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
