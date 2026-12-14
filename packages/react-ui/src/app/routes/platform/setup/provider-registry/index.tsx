import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Plus,
  Trash,
  Search,
  Key,
  Globe,
  CheckCircle2,
  XCircle,
  Shield,
} from 'lucide-react';
import { useState, useMemo } from 'react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { ConfirmationDeleteDialog } from '@/components/delete-dialog';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { flagsHooks } from '@/hooks/flags-hooks';
import { ApFlagId } from '@activepieces/shared';

// ── API helpers ──────────────────────────────────────────────────────

interface OAuthProvider {
  id: string;
  slug: string;
  displayName: string;
  authMode: string;
  categories?: string[];
  logoUrl?: string;
  nativeOAuthEnabled?: boolean;
}

interface IntegrationConfig {
  id: string;
  platformId: string;
  projectId: string | null;
  providerSlug: string;
  clientId: string;
  scopes?: string[];
  enabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: 'success' | 'failed' | null;
  lastTestError: string | null;
  created: string;
  updated: string;
}

const providerRegistryApi = {
  listProviders: async (params?: { search?: string; category?: string }): Promise<OAuthProvider[]> => {
    const result = await api.get<{ data: OAuthProvider[] }>('/v1/providers', { ...params, limit: 500 });
    return result?.data ?? result ?? [];
  },

  listPlatformConfigs: async (): Promise<IntegrationConfig[]> => {
    const result = await api.get<{ data: IntegrationConfig[] }>('/v1/platform-integration-configs');
    return result?.data ?? result ?? [];
  },

  upsertPlatformConfig: (body: {
    providerSlug: string;
    clientId: string;
    clientSecret: string;
    scopes?: string[];
  }) => api.post<IntegrationConfig>('/v1/platform-integration-configs', body),

  deletePlatformConfig: (id: string) =>
    api.delete<void>(`/v1/platform-integration-configs/${id}`),

  togglePlatformConfig: (id: string, enabled: boolean) =>
    api.patch<IntegrationConfig>(`/v1/platform-integration-configs/${id}/toggle`, { enabled }),

  testConfig: (projectId: string, body: { integrationConfigId: string; providerSlug: string; callbackUrl: string }) =>
    api.post<{ authorizationUrl: string; sessionId: string }>(`/v1/projects/${projectId}/oauth/test`, body),

  recordTestResult: (projectId: string, body: { integrationConfigId: string; success: boolean; error?: string; testConnectionId?: string }) =>
    api.post<{ success: boolean }>(`/v1/projects/${projectId}/oauth/test-result`, body),

  toggleNativeOAuth: (slug: string, enabled: boolean) =>
    api.patch(`/v1/providers/${slug}/native-oauth`, { enabled }),

  // Global (super admin) APIs
  listGlobalConfigs: async (): Promise<IntegrationConfig[]> => {
    const result = await api.get<{ data: IntegrationConfig[] }>('/v1/global-integration-configs');
    return result?.data ?? result ?? [];
  },

  upsertGlobalConfig: (body: {
    providerSlug: string;
    clientId: string;
    clientSecret: string;
    scopes?: string[];
  }) => api.post<IntegrationConfig>('/v1/global-integration-configs', body),

  deleteGlobalConfig: (id: string) =>
    api.delete<void>(`/v1/global-integration-configs/${id}`),

  toggleGlobalConfig: (id: string, enabled: boolean) =>
    api.patch<IntegrationConfig>(`/v1/global-integration-configs/${id}/toggle`, { enabled }),
};

type ConfigScope = 'global' | 'platform';

// ── Provider Logo with Fallback Chain ────────────────────────────────
// Provider logo with fallback chain.
// Uses <img> for SVGs — handles broken renders by checking naturalWidth on load.

function ProviderLogo({
  logoUrl,
  slug,
  alt,
  sizeClass = 'h-6 w-6',
}: {
  logoUrl?: string;
  slug?: string;
  alt: string;
  sizeClass?: string;
}) {
  const src = slug ? `/images/provider-logos/${slug}.svg` : logoUrl;
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    // Fallback: colored circle with initial
    const initial = (alt || slug || '?').charAt(0).toUpperCase();
    return (
      <div className={`${sizeClass} rounded bg-muted flex items-center justify-center text-xs font-semibold text-muted-foreground shrink-0`}>
        {initial}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={`${sizeClass} rounded object-contain`}
      onError={() => setFailed(true)}
      onLoad={(e) => {
        // Some SVGs with <use xlink:href> render as 0x0 — detect and fall back
        const img = e.currentTarget;
        if (img.naturalWidth === 0 || img.naturalHeight === 0) {
          setFailed(true);
        }
      }}
    />
  );
}

// ── Page Component ───────────────────────────────────────────────────

export default function ProviderRegistryPage() {
  const queryClient = useQueryClient();
  const { data: isSuperAdmin } = flagsHooks.useFlag<boolean>(ApFlagId.IS_SUPER_ADMIN);
  const [search, setSearch] = useState('');
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<OAuthProvider | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [scopes, setScopes] = useState('');
  // Super admins can toggle between managing global vs platform configs
  const [configScope, setConfigScope] = useState<ConfigScope>('platform');

  // Fetch all 400+ providers
  const { data: providers, isLoading: providersLoading } = useQuery({
    queryKey: ['providers', search],
    queryFn: () => providerRegistryApi.listProviders(search ? { search } : undefined),
  });

  // Fetch configured OAuth configs — switches based on scope for super admins
  const configsQueryKey = configScope === 'global'
    ? ['global-integration-configs']
    : ['platform-integration-configs'];
  const { data: configs, isLoading: configsLoading } = useQuery({
    queryKey: configsQueryKey,
    queryFn: () =>
      configScope === 'global'
        ? providerRegistryApi.listGlobalConfigs()
        : providerRegistryApi.listPlatformConfigs(),
  });

  const configuredSlugs = useMemo(() => {
    const map = new Map<string, IntegrationConfig>();
    if (configs && Array.isArray(configs)) {
      for (const cfg of configs) {
        map.set(cfg.providerSlug, cfg);
      }
    }
    return map;
  }, [configs]);

  const upsertMutation = useMutation({
    mutationFn: configScope === 'global'
      ? providerRegistryApi.upsertGlobalConfig
      : providerRegistryApi.upsertPlatformConfig,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: configsQueryKey });
      setConfigDialogOpen(false);
      setClientId('');
      setClientSecret('');
      setScopes('');
      setSelectedProvider(null);
      toast.success(t('OAuth credentials saved'));
    },
    onError: () => {
      toast.error(t('Failed to save OAuth credentials'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: configScope === 'global'
      ? providerRegistryApi.deleteGlobalConfig
      : providerRegistryApi.deletePlatformConfig,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: configsQueryKey });
      toast.success(t('OAuth credentials removed'));
    },
  });

  const toggleEnabledMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      configScope === 'global'
        ? providerRegistryApi.toggleGlobalConfig(id, enabled)
        : providerRegistryApi.togglePlatformConfig(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: configsQueryKey });
    },
  });

  const toggleNativeOAuthMutation = useMutation({
    mutationFn: ({ slug, enabled }: { slug: string; enabled: boolean }) =>
      providerRegistryApi.toggleNativeOAuth(slug, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      toast.success(t('Native OAuth setting updated'));
    },
  });

  const testConnection = async (provider: OAuthProvider, config: IntegrationConfig) => {
    // Use current projectId from authentication session
    const projectId = authenticationSession.getProjectId();
    if (!projectId) {
      toast.error(t('No project found to test against. Switch to a project first.'));
      return;
    }
    const callbackUrl = `${window.location.origin}/api/v1/oauth-callback`;
    try {
      const { authorizationUrl } = await providerRegistryApi.testConfig(projectId, {
        integrationConfigId: config.id,
        providerSlug: provider.slug,
        callbackUrl,
      });
      if (!authorizationUrl) {
        // No OAuth flow needed (API key / Basic) — marked as tested successfully server-side
        queryClient.invalidateQueries({ queryKey: ['platform-integration-configs'] });
        toast.success(t('Credentials validated'));
        return;
      }
      // Open OAuth popup
      const popup = window.open(authorizationUrl, 'oauth-test', 'width=600,height=700');
      if (!popup) {
        toast.error(t('Popup blocked — allow popups for this site'));
        return;
      }
      const result = await new Promise<{ success: boolean; error?: string; connectionId?: string }>((resolve) => {
        const listener = (event: MessageEvent) => {
          if (event.data?.type === 'oauth_success') {
            window.removeEventListener('message', listener);
            resolve({ success: true, connectionId: event.data.connectionId });
          } else if (event.data?.type === 'oauth_error') {
            window.removeEventListener('message', listener);
            resolve({ success: false, error: event.data.error });
          }
        };
        window.addEventListener('message', listener);
        // Timeout after 2 minutes
        setTimeout(() => {
          window.removeEventListener('message', listener);
          resolve({ success: false, error: 'Test timed out' });
        }, 120000);
      });
      await providerRegistryApi.recordTestResult(projectId, {
        integrationConfigId: config.id,
        success: result.success,
        error: result.error,
        testConnectionId: result.connectionId,
      });
      queryClient.invalidateQueries({ queryKey: ['platform-integration-configs'] });
      if (result.success) {
        toast.success(t('OAuth credentials work correctly'));
      } else {
        toast.error(t('Test failed: {error}', { error: result.error ?? 'Unknown' }));
      }
    } catch (err: any) {
      toast.error(t('Test failed: {error}', { error: err?.message ?? 'Unknown' }));
    }
  };

  const configuredProviders = useMemo(() => {
    if (!providers) return [];
    return providers.filter((p) => configuredSlugs.has(p.slug));
  }, [providers, configuredSlugs]);

  const unconfiguredProviders = useMemo(() => {
    if (!providers) return [];
    // Only show OAuth providers — API_KEY and BASIC don't need platform-level
    // OAuth app credentials (users enter their own keys directly).
    return providers
      .filter((p) => !configuredSlugs.has(p.slug) && (p.authMode === 'OAUTH2' || p.authMode === 'OAUTH2_CC'));
  }, [providers, configuredSlugs]);

  const openConfigDialog = (provider: OAuthProvider) => {
    setSelectedProvider(provider);
    const existing = configuredSlugs.get(provider.slug);
    if (existing) {
      setClientId(existing.clientId);
      setScopes(existing.scopes?.join(', ') ?? '');
    } else {
      setClientId('');
      setScopes('');
    }
    setClientSecret('');
    setConfigDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedProvider || !clientId || !clientSecret) return;
    upsertMutation.mutate({
      providerSlug: selectedProvider.slug,
      clientId,
      clientSecret,
      scopes: scopes ? scopes.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    });
  };

  // Project-agnostic callback URL — single URL works for all platforms + projects.
  // OAuth session (keyed by state parameter) already stores platformId + projectId.
  const redirectUrl = `${window.location.origin}/api/v1/oauth-callback`;

  return (
    <div className="flex flex-col w-full gap-4">
      <DashboardPageHeader
        title={t('OAuth Provider Registry')}
        description={t(
          'Configure OAuth credentials for your platform. Platform configs override global defaults; project configs (set elsewhere) override platform configs.',
        )}
      />

      {/* Scope switcher (super admin only) */}
      {isSuperAdmin && (
        <Card className="border-muted-foreground/20">
          <CardContent className="py-3 px-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">{t('Managing OAuth Configs For')}</p>
                <p className="text-xs text-muted-foreground">
                  {configScope === 'global'
                    ? t('Global: these apply to ALL platforms. Individual platforms can override with their own credentials.')
                    : t('Platform: these apply to your platform only. Override by creating project-level configs.')}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-1">
                <button
                  onClick={() => setConfigScope('global')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                    configScope === 'global'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Global')}
                </button>
                <button
                  onClick={() => setConfigScope('platform')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                    configScope === 'platform'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Platform')}
                </button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Redirect URL banner — admins need this to register in provider's OAuth app */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="py-3 px-4">
          <div className="flex items-start gap-3">
            <Globe className="h-5 w-5 text-primary mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium mb-1">{t('OAuth Redirect URL')}</p>
              <p className="text-xs text-muted-foreground mb-2">
                {t('Register this URL in each provider\'s OAuth app settings (Google, GitHub, Slack, etc.).')}
              </p>
              <code className="text-xs bg-background border rounded px-2 py-1 font-mono break-all inline-block">
                {redirectUrl}
              </code>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(redirectUrl);
                toast.success(t('Copied to clipboard'));
              }}
            >
              {t('Copy')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Configured providers section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold">
            {t('Configured Providers')} ({configuredProviders.length})
          </h3>
        </div>

        {configuredProviders.length === 0 && !configsLoading && (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              {t('No OAuth providers configured yet. Add your first provider below.')}
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {configuredProviders.map((provider) => {
            const config = configuredSlugs.get(provider.slug)!;
            return (
              <Card key={provider.slug} className="relative">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <ProviderLogo logoUrl={provider.logoUrl} slug={provider.slug} alt={provider.displayName} sizeClass="h-8 w-8" />
                      <div>
                        <CardTitle className="text-base">{provider.displayName}</CardTitle>
                        <p className="text-xs text-muted-foreground">{provider.slug}</p>
                      </div>
                    </div>
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                    <Key className="h-3 w-3" />
                    <span className="font-mono text-xs">
                      {config.clientId.substring(0, 20)}...
                    </span>
                  </div>
                  {config.scopes && config.scopes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-2">
                      {config.scopes.slice(0, 3).map((scope) => (
                        <Badge key={scope} variant="outline" className="text-xs">
                          {scope}
                        </Badge>
                      ))}
                      {config.scopes.length > 3 && (
                        <Badge variant="outline" className="text-xs">
                          +{config.scopes.length - 3}
                        </Badge>
                      )}
                    </div>
                  )}
                  {/* Test status badge */}
                  {config.lastTestStatus && (
                    <div className="mb-2 text-xs flex items-center gap-1">
                      {config.lastTestStatus === 'success' ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-green-500" />
                          <span className="text-green-600">{t('Tested OK')}</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3 text-destructive" />
                          <span className="text-destructive">{t('Test failed')}</span>
                        </>
                      )}
                      {config.lastTestedAt && (
                        <span className="text-muted-foreground">
                          · {new Date(config.lastTestedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  )}
                  {/* Enabled toggle */}
                  <div className="flex items-center justify-between mb-2 text-xs">
                    <span className="text-muted-foreground">{t('Enabled')}</span>
                    <input
                      type="checkbox"
                      checked={config.enabled}
                      onChange={(e) => toggleEnabledMutation.mutate({ id: config.id, enabled: e.target.checked })}
                      className="ml-2 cursor-pointer"
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => testConnection(provider, config)}
                    >
                      {t('Test')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openConfigDialog(provider)}
                    >
                      {t('Edit')}
                    </Button>
                    <ConfirmationDeleteDialog
                      title={t('Remove OAuth Credentials')}
                      message={t(
                        'This will remove the global OAuth credentials for {provider}. Existing connections will stop refreshing.',
                        { provider: provider.displayName },
                      )}
                      entityName={provider.displayName}
                      mutationFn={async () => {
                        await deleteMutation.mutateAsync(config.id);
                      }}
                    >
                      <Button size="sm" variant="ghost" className="text-destructive">
                        <Trash className="h-4 w-4" />
                      </Button>
                    </ConfirmationDeleteDialog>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <Separator />

      {/* Available providers to configure */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <h3 className="text-lg font-semibold">{t('Available Providers')}</h3>
          </div>
          <div className="relative w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('Search providers...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
          {unconfiguredProviders.map((provider) => (
            <Card
              key={provider.slug}
              className="cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => openConfigDialog(provider)}
            >
              <CardContent className="py-3 px-4">
                <div className="flex items-center gap-3">
                  <ProviderLogo logoUrl={provider.logoUrl} slug={provider.slug} alt={provider.displayName} sizeClass="h-6 w-6" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{provider.displayName}</p>
                    <p className="text-xs text-muted-foreground">{provider.authMode}</p>
                  </div>
                  <Plus className="h-4 w-4 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {providersLoading && (
          <p className="text-center text-muted-foreground py-8">{t('Loading providers...')}</p>
        )}
      </div>

      {/* Configure OAuth Dialog */}
      <Dialog open={configDialogOpen} onOpenChange={setConfigDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              {selectedProvider && (
                <ProviderLogo
                  logoUrl={selectedProvider.logoUrl}
                  slug={selectedProvider.slug}
                  alt={selectedProvider.displayName}
                  sizeClass="h-6 w-6"
                />
              )}
              {selectedProvider?.displayName ? t('Configure {provider}', { provider: selectedProvider.displayName }) : t('Configure Provider')}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">
            <p className="text-sm text-muted-foreground">
              {t(
                'These credentials will be used globally for all customers. Customers can override with their own OAuth app at the project level.',
              )}
            </p>

            <div className="space-y-2">
              <Label>{t('Client ID')}</Label>
              <Input
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="e.g. 123456789.apps.googleusercontent.com"
              />
            </div>

            <div className="space-y-2">
              <Label>{t('Client Secret')}</Label>
              <Input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={
                  configuredSlugs.has(selectedProvider?.slug ?? '')
                    ? t('Enter new secret to update (leave blank to keep existing)')
                    : t('Enter client secret')
                }
              />
            </div>

            <div className="space-y-2">
              <Label>{t('Scopes (optional)')}</Label>
              <Input
                value={scopes}
                onChange={(e) => setScopes(e.target.value)}
                placeholder="e.g. email, profile, https://www.googleapis.com/auth/gmail.modify"
              />
              <p className="text-xs text-muted-foreground">
                {t('Comma-separated list. Leave blank to use the provider defaults.')}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfigDialogOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button
              onClick={handleSave}
              disabled={!clientId || !clientSecret || upsertMutation.isPending}
            >
              {upsertMutation.isPending ? t('Saving...') : t('Save Credentials')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
