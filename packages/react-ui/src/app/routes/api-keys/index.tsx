import type {
  ApiKey,
  ApiKeyResponseWithValue,
  CreateApiKeyRequest,
} from '@activepieces/shared';
type Location = { id: string; name: string; status: string; type: string };
import { t } from 'i18next';
import {
  Check,
  Copy,
  FolderGit2,
  Globe2,
  Key,
  MapPin,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { projectApiKeyHooks } from '@/features/api-keys/lib/api-key-hooks';

// Labels/descriptions/grouping for scopes now come from the server's /scopes
// catalog (single source of truth in shared: MEMORY_API_SCOPE_CATALOG), so a
// new capability (brain, policy, …) shows up here by adding one row there — no
// hardcoded copy to keep in sync. This fallback only covers an older server
// that returns the flat `scopes` list without a `catalog`.
type ScopeInfo = { scope: string; group: string; label: string; description: string };
const FALLBACK_SCOPE_INFO: Record<string, Omit<ScopeInfo, 'scope'>> = {
  'memory:read': {
    group: 'Memory',
    label: 'Read memory',
    description:
      'Search & read memory, run predictions, read behaviors & cohorts, and read outcome effectiveness.',
  },
  'memory:write': {
    group: 'Memory',
    label: 'Write memory',
    description:
      'Save & update memory, extract patterns, and record decisions & outcomes (the learning loop).',
  },
};
const fallbackInfo = (scope: string): ScopeInfo => ({
  scope,
  group: FALLBACK_SCOPE_INFO[scope]?.group ?? 'Other',
  label: FALLBACK_SCOPE_INFO[scope]?.label ?? scope,
  description: FALLBACK_SCOPE_INFO[scope]?.description ?? '',
});

/** Group an ordered scope catalog into [group, scopes[]] buckets, group order
 *  following first appearance. */
function groupScopes(catalog: ScopeInfo[]): Array<[string, ScopeInfo[]]> {
  const order: string[] = [];
  const byGroup = new Map<string, ScopeInfo[]>();
  for (const info of catalog) {
    if (!byGroup.has(info.group)) {
      byGroup.set(info.group, []);
      order.push(info.group);
    }
    byGroup.get(info.group)!.push(info);
  }
  return order.map((g) => [g, byGroup.get(g)!]);
}

// locations feature dir stripped along with the locations app module.
const locationHooks = {
  useList(_projectId: string, _includeRetired?: boolean) {
    return { data: [] as Location[] };
  },
};
import { authenticationSession } from '@/lib/authentication-session';

type CreateKeyForm = {
  displayName: string;
  rateLimitPerMinute?: number;
  expiresAt?: string;
  locationId: string | '';
  scopes: Record<string, boolean>;
};

export default function ApiKeysPage() {
  const projectId = authenticationSession.getProjectId()!;
  const { data: keys, isLoading } = projectApiKeyHooks.useList(projectId);
  const { data: scopesData } = projectApiKeyHooks.useAvailableScopes(projectId);
  const { data: flatLocations } = locationHooks.useList(projectId, false);
  const createMutation = projectApiKeyHooks.useCreate(projectId);
  const revokeMutation = projectApiKeyHooks.useRevoke(projectId);
  const updateMutation = projectApiKeyHooks.useUpdate(projectId);

  // Editing permissions in place. Rotating a key to widen its scopes means
  // every consumer of that secret breaks, so scopes are editable on the
  // existing key — the value never changes.
  const [editingKey, setEditingKey] = useState<ApiKey | null>(null);
  const [editScopes, setEditScopes] = useState<Record<string, boolean>>({});

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newlyCreated, setNewlyCreated] =
    useState<ApiKeyResponseWithValue | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedProjectId, setCopiedProjectId] = useState(false);
  const [copiedBoth, setCopiedBoth] = useState(false);

  const form = useForm<CreateKeyForm>({
    defaultValues: {
      displayName: '',
      rateLimitPerMinute: undefined,
      expiresAt: undefined,
      locationId: '',
      scopes: {},
    },
  });

  // Prefer the server's grouped catalog; fall back to the flat scope list.
  const scopeCatalog: ScopeInfo[] =
    scopesData?.catalog ?? (scopesData?.scopes ?? []).map(fallbackInfo);
  const availableScopes = scopeCatalog.map((s) => s.scope);
  const groupedScopes = groupScopes(scopeCatalog);
  const locations: Location[] = flatLocations ?? [];
  const hasLocations = locations.length > 0;
  const locationLabel = (id: string | null | undefined): string => {
    if (!id) return t('Project-wide (no location)');
    const loc = locations.find((l) => l.id === id);
    return loc ? loc.name : id;
  };

  const onSubmit = async (values: CreateKeyForm) => {
    const selectedScopes = Object.entries(values.scopes)
      .filter(([, checked]) => checked)
      .map(([scope]) => scope);
    if (selectedScopes.length === 0) {
      toast.error(t('Select at least one scope'));
      return;
    }
    const body: CreateApiKeyRequest = {
      displayName: values.displayName,
      permissions: selectedScopes,
      rateLimitPerMinute: values.rateLimitPerMinute,
      expiresAt: values.expiresAt || undefined,
      locationId: values.locationId || null,
    };
    try {
      const created = await createMutation.mutateAsync(body);
      setNewlyCreated(created);
      setDialogOpen(false);
      form.reset({
        displayName: '',
        rateLimitPerMinute: undefined,
        expiresAt: undefined,
        locationId: '',
        scopes: {},
      });
    } catch (err) {
      toast.error(t('Failed to create API key'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const onRevoke = async (key: ApiKey) => {
    if (
      !confirm(
        t('Revoke "{name}"? This cannot be undone.', { name: key.displayName }),
      )
    )
      return;
    try {
      await revokeMutation.mutateAsync(key.id);
      toast.success(t('API key revoked'));
    } catch (err) {
      toast.error(t('Revoke failed'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  /** Open the editor prefilled with the key's current scopes. */
  const onEditPermissions = (key: ApiKey) => {
    const current = key.permissions ?? [];
    setEditScopes(
      Object.fromEntries(availableScopes.map((s) => [s, current.includes(s)])),
    );
    setEditingKey(key);
  };

  const onSavePermissions = async () => {
    if (!editingKey) return;
    const selected = Object.entries(editScopes)
      .filter(([, checked]) => checked)
      .map(([scope]) => scope);
    // An empty permissions array means FULL ACCESS server-side, so an empty
    // selection would silently widen the key instead of narrowing it — refuse
    // rather than escalate privilege by accident.
    if (selected.length === 0) {
      toast.error(t('Select at least one scope'));
      return;
    }
    try {
      await updateMutation.mutateAsync({
        keyId: editingKey.id,
        body: { permissions: selected },
      });
      toast.success(t('Permissions updated'), {
        description: t('The key value is unchanged — no need to re-issue it.'),
      });
      setEditingKey(null);
    } catch (err) {
      toast.error(t('Failed to update permissions'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const copyToClipboard = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyProjectId = async () => {
    await navigator.clipboard.writeText(projectId);
    setCopiedProjectId(true);
    setTimeout(() => setCopiedProjectId(false), 2000);
  };

  // Both halves in one shot, in the shape people actually paste them into —
  // an env block. Saves the two-trip copy dance while the secret is still on
  // screen for the only time it ever will be.
  const copyBoth = async (secret: string) => {
    await navigator.clipboard.writeText(
      `API_TOKEN=${secret}\nPROJECT_ID=${projectId}`,
    );
    setCopiedBoth(true);
    setTimeout(() => setCopiedBoth(false), 2000);
  };

  const visibleKeys = useMemo(
    () => (keys ?? []).filter((k) => k.status !== 'revoked'),
    [keys],
  );

  return (
    <div className="container mx-auto py-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Key className="w-6 h-6" /> {t('API Keys')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Issue API keys for external systems (Acme, partner integrations, your own app code). Keys are scoped to specific permissions, optionally scoped to a single location, and rate-limitable.',
            )}
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="w-4 h-4 mr-1" /> {t('New API key')}
        </Button>
      </div>

      <Card>
        <CardContent className="py-3">
          <div className="flex items-center gap-3 flex-wrap">
            <FolderGit2 className="w-4 h-4 text-muted-foreground shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-medium text-muted-foreground">
                {t('Project ID')}
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {t('API base path')}: /v1/projects/{projectId}/…
              </span>
            </div>
            <code className="bg-muted px-2 py-1 rounded font-mono text-xs break-all">
              {projectId}
            </code>
            <Button size="sm" variant="outline" onClick={copyProjectId}>
              {copiedProjectId ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {newlyCreated && (
        <Alert>
          <ShieldAlert className="w-4 h-4" />
          <AlertDescription className="space-y-2">
            <div className="font-semibold">
              {t('Save this key now. You will not be able to see it again.')}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-16 shrink-0">
                {t('Secret')}
              </span>
              <code className="bg-muted px-2 py-1 rounded flex-1 break-all font-mono text-xs">
                {newlyCreated.value}
              </code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copyToClipboard(newlyCreated.value)}
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </Button>
            </div>

            {/* The project id is repeated here on purpose. Every call needs BOTH
                the secret and the project id (the API is scoped
                /v1/projects/:projectId/…), and the secret is only visible once —
                so making people scroll to a different card to collect the second
                half is exactly when they lose the first. */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-16 shrink-0">
                {t('Project ID')}
              </span>
              <code className="bg-muted px-2 py-1 rounded flex-1 break-all font-mono text-xs">
                {projectId}
              </code>
              <Button size="sm" variant="outline" onClick={copyProjectId}>
                {copiedProjectId ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </Button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button size="sm" onClick={() => copyBoth(newlyCreated.value)}>
                {copiedBoth ? (
                  <Check className="w-4 h-4 mr-1" />
                ) : (
                  <Copy className="w-4 h-4 mr-1" />
                )}
                {t('Copy both')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setNewlyCreated(null)}
              >
                {t('Dismiss')}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Active keys')}</CardTitle>
          <CardDescription>
            {t(
              'Each row shows name, scopes, location, rate limit, and last-used time. Only the last 4 characters of the secret are visible.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && (
            <p className="text-sm text-muted-foreground">{t('Loading...')}</p>
          )}
          {!isLoading && visibleKeys.length === 0 && (
            <Alert>
              <AlertDescription>
                {t(
                  'No API keys yet. Click "New API key" to issue your first one.',
                )}
              </AlertDescription>
            </Alert>
          )}
          <div className="space-y-2">
            {visibleKeys.map((key) => (
              <div
                key={key.id}
                className="rounded-md border p-3 flex items-start gap-3"
              >
                <Key className="w-4 h-4 mt-1 text-muted-foreground" />
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{key.displayName}</span>
                    <Badge variant="outline" className="text-xs font-mono">
                      ...{key.truncatedValue}
                    </Badge>
                    {key.locationId ? (
                      <Badge variant="outline" className="text-xs">
                        <MapPin className="w-3 h-3 mr-1" />
                        {locationLabel(key.locationId)}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs">
                        <Globe2 className="w-3 h-3 mr-1" />
                        {t('Project-wide')}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1 flex items-center flex-wrap gap-1">
                    {(key.permissions ?? []).map((s) => (
                      <Badge
                        key={s}
                        variant="outline"
                        className="text-[10px] font-mono"
                      >
                        {s}
                      </Badge>
                    ))}
                    {(!key.permissions || key.permissions.length === 0) && (
                      <Badge variant="outline" className="text-[10px]">
                        {t('full access')}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {t('Rate limit')}:{' '}
                    {key.rateLimitPerMinute
                      ? `${key.rateLimitPerMinute} req/min`
                      : t('platform default')}
                    {' · '}
                    {key.lastUsedAt
                      ? `${t('Last used')} ${new Date(
                          key.lastUsedAt,
                        ).toLocaleString()}`
                      : t('Never used')}
                    {' · '}
                    {t('Created')} {new Date(key.created).toLocaleDateString()}
                    {key.expiresAt && (
                      <>
                        {' '}
                        {' · '} {t('Expires')}{' '}
                        {new Date(key.expiresAt).toLocaleDateString()}
                      </>
                    )}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onEditPermissions(key)}
                  title={t('Edit permissions')}
                >
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onRevoke(key)}
                  title={t('Revoke')}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{t('Create API key')}</DialogTitle>
            <DialogDescription>
              {t(
                'Name it for the integration that will use it (e.g. "Acme production", "Store 1234 POS"). Pick scopes + an optional location — the key will only operate within that location subtree.',
              )}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
              <FormField
                control={form.control}
                name="displayName"
                rules={{ required: true, minLength: 1, maxLength: 128 }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Display name')}</FormLabel>
                    <FormControl>
                      <Input placeholder="Acme production" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {hasLocations && (
                <FormField
                  control={form.control}
                  name="locationId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Location scope')}</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('Project-wide (no location)')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="">
                            {t('Project-wide (no location)')}
                          </SelectItem>
                          {locations.map((loc) => (
                            <SelectItem key={loc.id} value={loc.id}>
                              {loc.name} ({loc.type})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="rateLimitPerMinute"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Rate limit (req/min)')}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          max={100000}
                          placeholder={t('default')}
                          value={field.value ?? ''}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            )
                          }
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="expiresAt"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Expires at')}</FormLabel>
                      <FormControl>
                        <Input type="datetime-local" {...field} />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <div>
                <Label>{t('Scopes')}</Label>
                <div className="space-y-3 mt-1 rounded-md border p-3 max-h-[300px] overflow-y-auto">
                  {groupedScopes.map(([group, infos]) => (
                    <div key={group} className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {group}
                      </div>
                      {infos.map((info) => (
                        <div key={info.scope} className="flex items-start gap-2">
                          <Checkbox
                            id={`scope-${info.scope}`}
                            className="mt-0.5"
                            checked={form.watch(`scopes.${info.scope}`) ?? false}
                            onCheckedChange={(v) =>
                              form.setValue(`scopes.${info.scope}`, v === true)
                            }
                          />
                          <div className="flex flex-col">
                            <Label
                              htmlFor={`scope-${info.scope}`}
                              className="text-sm cursor-pointer flex items-center gap-2"
                            >
                              {info.label}
                              <span className="text-[10px] font-mono text-muted-foreground">
                                {info.scope}
                              </span>
                            </Label>
                            {info.description && (
                              <span className="text-xs text-muted-foreground">
                                {t(info.description)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {t('Create')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Edit permissions in place. The key value never changes, so widening or
          narrowing scopes doesn't force a re-issue that would break every
          consumer of the secret. */}
      <Dialog
        open={editingKey !== null}
        onOpenChange={(open) => !open && setEditingKey(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Edit permissions')}</DialogTitle>
            <DialogDescription>
              {t(
                'Change what "{name}" can do. The key value is unchanged, so integrations using it keep working.',
                { name: editingKey?.displayName ?? '' },
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 max-h-[320px] overflow-y-auto">
            {groupedScopes.map(([group, infos]) => (
              <div key={group} className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {group}
                </div>
                {infos.map((info) => (
                  <div key={info.scope} className="flex items-start gap-2">
                    <Checkbox
                      id={`edit-scope-${info.scope}`}
                      checked={editScopes[info.scope] ?? false}
                      onCheckedChange={(checked) =>
                        setEditScopes((prev) => ({
                          ...prev,
                          [info.scope]: checked === true,
                        }))
                      }
                    />
                    <div className="grid gap-0.5 leading-none">
                      <label
                        htmlFor={`edit-scope-${info.scope}`}
                        className="text-sm font-medium cursor-pointer flex items-center gap-2"
                      >
                        {info.label}
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {info.scope}
                        </span>
                      </label>
                      {info.description && (
                        <p className="text-xs text-muted-foreground">
                          {t(info.description)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingKey(null)}>
              {t('Cancel')}
            </Button>
            <Button
              onClick={onSavePermissions}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? t('Saving…') : t('Save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
