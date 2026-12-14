import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Brain,
  Cloud,
  CreditCard,
  Globe,
  Github,
  Key,
  Loader2,
  MousePointer,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  aiAccountsApi,
  AiDeveloperAccount,
  AiDeveloperAccountProvider,
  AiDeveloperAccountStatus,
} from '@/features/platform-admin/lib/ai-accounts-api';

const PROVIDER_ICONS: Record<string, React.ReactNode> = {
  anthropic: <Brain className="size-4" />,
  openai: <Sparkles className="size-4" />,
  google: <Globe className="size-4" />,
  aws_bedrock: <Cloud className="size-4" />,
  azure_openai: <Server className="size-4" />,
  github_copilot: <Github className="size-4" />,
  cursor: <MousePointer className="size-4" />,
};

const PROVIDER_NAMES: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google AI',
  aws_bedrock: 'AWS Bedrock',
  azure_openai: 'Azure OpenAI',
  github_copilot: 'GitHub Copilot',
  cursor: 'Cursor',
};

const STATUS_VARIANT: Record<AiDeveloperAccountStatus, 'default' | 'destructive' | 'outline' | 'success'> = {
  active: 'success',
  suspended: 'destructive',
  expired: 'outline',
  pending: 'default',
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatDate(date: string | null): string {
  if (!date) return '-';
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function ProviderBadge({ provider }: { provider: string }) {
  return (
    <div className="flex items-center gap-2">
      {PROVIDER_ICONS[provider] ?? <Key className="size-4" />}
      <span>{PROVIDER_NAMES[provider] ?? provider}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: AiDeveloperAccountStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

// --- Summary Cards ---
function SummaryCards() {
  const { data: summary, isLoading } = useQuery({
    queryKey: ['ai-accounts-summary'],
    queryFn: () => aiAccountsApi.getSummary(),
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!summary) return null;

  const providerEntries = Object.entries(summary.providerBreakdown);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">
            {t('Total Accounts')}
          </CardTitle>
          <Key className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{summary.totalAccounts}</div>
          <p className="text-xs text-muted-foreground">
            {summary.activeAccounts} {t('active')} / {summary.suspendedAccounts}{' '}
            {t('suspended')}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">
            {t('Monthly Spend')}
          </CardTitle>
          <CreditCard className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {formatCurrency(
              summary.totalMonthlySubscriptionCost + summary.totalApiCostUsd,
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatCurrency(summary.totalMonthlySubscriptionCost)}{' '}
            {t('subscriptions')} + {formatCurrency(summary.totalApiCostUsd)}{' '}
            {t('API')}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">
            {t('Active Developers')}
          </CardTitle>
          <Users className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{summary.assignedAccounts}</div>
          <p className="text-xs text-muted-foreground">
            {summary.unassignedAccounts} {t('unassigned')} /{' '}
            {summary.totalAccounts > 0
              ? Math.round(
                  (summary.assignedAccounts / summary.totalAccounts) * 100,
                )
              : 0}
            % {t('utilization')}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">
            {t('Providers')}
          </CardTitle>
          <Globe className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{providerEntries.length}</div>
          <div className="flex flex-wrap gap-1 mt-1">
            {providerEntries.map(([provider, count]) => (
              <Badge key={provider} variant="outline" className="text-xs">
                {PROVIDER_NAMES[provider] ?? provider}: {count}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// --- Add API Key Dialog ---
function AddApiKeyDialog({
  onSuccess,
}: {
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<AiDeveloperAccountProvider>('anthropic');
  const [displayName, setDisplayName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [teamId, setTeamId] = useState('');
  const [notes, setNotes] = useState('');

  const createMutation = useMutation({
    mutationFn: () =>
      aiAccountsApi.create({
        provider,
        accountType: 'api_key',
        displayName,
        apiKey,
        teamId: teamId || undefined,
        notes: notes || undefined,
      }),
    onSuccess: () => {
      toast.success(t('API key added successfully'));
      setOpen(false);
      resetForm();
      onSuccess();
    },
    onError: () => {
      toast.error(t('Failed to add API key'));
    },
  });

  const resetForm = () => {
    setProvider('anthropic');
    setDisplayName('');
    setApiKey('');
    setTeamId('');
    setNotes('');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4 mr-2" />
          {t('Add API Key')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('Add API Key')}</DialogTitle>
          <DialogDescription>
            {t(
              'Add a new AI provider API key. The key will be encrypted and stored securely.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label>{t('Provider')}</Label>
            <Select
              value={provider}
              onValueChange={(v) => setProvider(v as AiDeveloperAccountProvider)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="anthropic">
                  <ProviderBadge provider="anthropic" />
                </SelectItem>
                <SelectItem value="openai">
                  <ProviderBadge provider="openai" />
                </SelectItem>
                <SelectItem value="google">
                  <ProviderBadge provider="google" />
                </SelectItem>
                <SelectItem value="aws_bedrock">
                  <ProviderBadge provider="aws_bedrock" />
                </SelectItem>
                <SelectItem value="azure_openai">
                  <ProviderBadge provider="azure_openai" />
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>{t('Display Name')}</Label>
            <Input
              placeholder={t('e.g., Production Anthropic Key')}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('API Key')}</Label>
            <Input
              type="password"
              placeholder={t('Paste your API key')}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('Team / Department (optional)')}</Label>
            <Input
              placeholder={t('e.g., Engineering')}
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('Notes (optional)')}</Label>
            <Textarea
              placeholder={t('Any additional notes...')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={
              !displayName || !apiKey || createMutation.isPending
            }
          >
            {createMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {t('Add Key')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Add Subscription Dialog ---
function AddSubscriptionDialog({
  onSuccess,
}: {
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<AiDeveloperAccountProvider>('anthropic');
  const [displayName, setDisplayName] = useState('');
  const [subscriptionPlan, setSubscriptionPlan] = useState('');
  const [subscriptionCostMonthly, setSubscriptionCostMonthly] = useState('');
  const [renewalDate, setRenewalDate] = useState('');
  const [notes, setNotes] = useState('');

  const PLAN_OPTIONS: Record<string, string[]> = {
    anthropic: ['Claude Free', 'Claude Pro', 'Claude Max'],
    openai: ['ChatGPT Free', 'ChatGPT Plus', 'ChatGPT Team', 'ChatGPT Enterprise'],
    github_copilot: ['Copilot Individual', 'Copilot Business', 'Copilot Enterprise'],
    cursor: ['Cursor Hobby', 'Cursor Pro', 'Cursor Business'],
    google: ['Gemini Free', 'Gemini Advanced'],
    aws_bedrock: ['On-Demand', 'Provisioned Throughput'],
    azure_openai: ['Pay-As-You-Go', 'Provisioned Throughput'],
  };

  const createMutation = useMutation({
    mutationFn: () =>
      aiAccountsApi.create({
        provider,
        accountType: 'subscription',
        displayName,
        subscriptionPlan,
        subscriptionCostMonthly: subscriptionCostMonthly
          ? parseFloat(subscriptionCostMonthly)
          : undefined,
        renewalDate: renewalDate || undefined,
        notes: notes || undefined,
      }),
    onSuccess: () => {
      toast.success(t('Subscription added successfully'));
      setOpen(false);
      resetForm();
      onSuccess();
    },
    onError: () => {
      toast.error(t('Failed to add subscription'));
    },
  });

  const resetForm = () => {
    setProvider('anthropic');
    setDisplayName('');
    setSubscriptionPlan('');
    setSubscriptionCostMonthly('');
    setRenewalDate('');
    setNotes('');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4 mr-2" />
          {t('Add Subscription')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('Add Subscription')}</DialogTitle>
          <DialogDescription>
            {t('Track an AI tool subscription for your organization.')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label>{t('Provider')}</Label>
            <Select
              value={provider}
              onValueChange={(v) => {
                setProvider(v as AiDeveloperAccountProvider);
                setSubscriptionPlan('');
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="anthropic">
                  <ProviderBadge provider="anthropic" />
                </SelectItem>
                <SelectItem value="openai">
                  <ProviderBadge provider="openai" />
                </SelectItem>
                <SelectItem value="github_copilot">
                  <ProviderBadge provider="github_copilot" />
                </SelectItem>
                <SelectItem value="cursor">
                  <ProviderBadge provider="cursor" />
                </SelectItem>
                <SelectItem value="google">
                  <ProviderBadge provider="google" />
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>{t('Plan')}</Label>
            <Select
              value={subscriptionPlan}
              onValueChange={setSubscriptionPlan}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('Select a plan')} />
              </SelectTrigger>
              <SelectContent>
                {(PLAN_OPTIONS[provider] ?? []).map((plan) => (
                  <SelectItem key={plan} value={plan}>
                    {plan}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>{t('Display Name')}</Label>
            <Input
              placeholder={t('e.g., John - Claude Max')}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('Monthly Cost (USD)')}</Label>
            <Input
              type="number"
              placeholder="19.00"
              value={subscriptionCostMonthly}
              onChange={(e) => setSubscriptionCostMonthly(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('Renewal Date')}</Label>
            <Input
              type="date"
              value={renewalDate}
              onChange={(e) => setRenewalDate(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label>{t('Notes (optional)')}</Label>
            <Textarea
              placeholder={t('Any additional notes...')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={
              !displayName || !subscriptionPlan || createMutation.isPending
            }
          >
            {createMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {t('Add Subscription')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Rotate Key Dialog ---
function RotateKeyDialog({
  account,
  onSuccess,
}: {
  account: AiDeveloperAccount;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [newKey, setNewKey] = useState('');

  const rotateMutation = useMutation({
    mutationFn: () => aiAccountsApi.rotateKey(account.id, newKey),
    onSuccess: () => {
      toast.success(t('API key rotated successfully'));
      setOpen(false);
      setNewKey('');
      onSuccess();
    },
    onError: () => {
      toast.error(t('Failed to rotate key'));
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <RefreshCw className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Rotate API Key')}</DialogTitle>
          <DialogDescription>
            {t('Replace the current API key for')} {account.displayName}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label>{t('New API Key')}</Label>
            <Input
              type="password"
              placeholder={t('Paste new API key')}
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => rotateMutation.mutate()}
            disabled={!newKey || rotateMutation.isPending}
          >
            {rotateMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {t('Rotate Key')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- API Keys Tab ---
function ApiKeysTab() {
  const queryClient = useQueryClient();
  const { data: accounts, isLoading } = useQuery({
    queryKey: ['ai-accounts', 'api_key'],
    queryFn: () => aiAccountsApi.list({ accountType: 'api_key' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => aiAccountsApi.delete(id),
    onSuccess: () => {
      toast.success(t('API key revoked'));
      refetch();
    },
    onError: () => {
      toast.error(t('Failed to revoke key'));
    },
  });

  const suspendMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AiDeveloperAccountStatus }) =>
      aiAccountsApi.update(id, { status }),
    onSuccess: () => {
      toast.success(t('Account status updated'));
      refetch();
    },
  });

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey: ['ai-accounts'] });
    queryClient.invalidateQueries({ queryKey: ['ai-accounts-summary'] });
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-end mb-4">
        <AddApiKeyDialog onSuccess={refetch} />
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Provider')}</TableHead>
              <TableHead>{t('Display Name')}</TableHead>
              <TableHead>{t('Key Hint')}</TableHead>
              <TableHead>{t('Assigned To')}</TableHead>
              <TableHead>{t('Status')}</TableHead>
              <TableHead>{t('Last Used')}</TableHead>
              <TableHead className="text-right">{t('Tokens Used')}</TableHead>
              <TableHead className="text-right">{t('Cost')}</TableHead>
              <TableHead className="text-right">{t('Actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts?.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                  {t('No API keys added yet. Click "Add API Key" to get started.')}
                </TableCell>
              </TableRow>
            )}
            {accounts?.map((account) => (
              <TableRow key={account.id}>
                <TableCell>
                  <ProviderBadge provider={account.provider} />
                </TableCell>
                <TableCell className="font-medium">
                  {account.displayName}
                </TableCell>
                <TableCell className="font-mono text-sm text-muted-foreground">
                  {account.apiKeyHint
                    ? `...${account.apiKeyHint}`
                    : '-'}
                </TableCell>
                <TableCell>
                  {account.userId ? (
                    <Badge variant="outline">{account.userId.slice(0, 8)}</Badge>
                  ) : (
                    <span className="text-muted-foreground text-sm">
                      {t('Unassigned')}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge status={account.status} />
                </TableCell>
                <TableCell className="text-sm">
                  {formatDate(account.lastUsedAt)}
                </TableCell>
                <TableCell className="text-right text-sm">
                  {formatNumber(account.totalTokensUsed)}
                </TableCell>
                <TableCell className="text-right text-sm">
                  {formatCurrency(Number(account.totalCostUsd))}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      title={t('Assign to user')}
                    >
                      <UserPlus className="size-4" />
                    </Button>
                    <RotateKeyDialog account={account} onSuccess={refetch} />
                    {account.status === 'active' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        title={t('Suspend')}
                        onClick={() =>
                          suspendMutation.mutate({
                            id: account.id,
                            status: 'suspended',
                          })
                        }
                      >
                        <AlertTriangle className="size-4 text-yellow-500" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        title={t('Activate')}
                        onClick={() =>
                          suspendMutation.mutate({
                            id: account.id,
                            status: 'active',
                          })
                        }
                      >
                        <Key className="size-4 text-green-500" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      title={t('Revoke')}
                      onClick={() => deleteMutation.mutate(account.id)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// --- Subscriptions Tab ---
function SubscriptionsTab() {
  const queryClient = useQueryClient();
  const { data: accounts, isLoading } = useQuery({
    queryKey: ['ai-accounts', 'subscription'],
    queryFn: () => aiAccountsApi.list({ accountType: 'subscription' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => aiAccountsApi.delete(id),
    onSuccess: () => {
      toast.success(t('Subscription removed'));
      refetch();
    },
    onError: () => {
      toast.error(t('Failed to remove subscription'));
    },
  });

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey: ['ai-accounts'] });
    queryClient.invalidateQueries({ queryKey: ['ai-accounts-summary'] });
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-end mb-4">
        <AddSubscriptionDialog onSuccess={refetch} />
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Provider + Plan')}</TableHead>
              <TableHead>{t('Display Name')}</TableHead>
              <TableHead>{t('Developer')}</TableHead>
              <TableHead className="text-right">{t('Monthly Cost')}</TableHead>
              <TableHead>{t('Renewal Date')}</TableHead>
              <TableHead>{t('Status')}</TableHead>
              <TableHead className="text-right">{t('Actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts?.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  {t(
                    'No subscriptions tracked yet. Click "Add Subscription" to get started.',
                  )}
                </TableCell>
              </TableRow>
            )}
            {accounts?.map((account) => (
              <TableRow key={account.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <ProviderBadge provider={account.provider} />
                    {account.subscriptionPlan && (
                      <Badge variant="outline" className="ml-1">
                        {account.subscriptionPlan}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="font-medium">
                  {account.displayName}
                </TableCell>
                <TableCell>
                  {account.userId ? (
                    <Badge variant="outline">{account.userId.slice(0, 8)}</Badge>
                  ) : (
                    <span className="text-muted-foreground text-sm">
                      {t('Unassigned')}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {account.subscriptionCostMonthly
                    ? formatCurrency(Number(account.subscriptionCostMonthly))
                    : '-'}
                </TableCell>
                <TableCell className="text-sm">
                  {formatDate(account.renewalDate)}
                </TableCell>
                <TableCell>
                  <StatusBadge status={account.status} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      title={t('Remove')}
                      onClick={() => deleteMutation.mutate(account.id)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// --- Usage Tab ---
function UsageTab() {
  const { data: accounts, isLoading } = useQuery({
    queryKey: ['ai-accounts'],
    queryFn: () => aiAccountsApi.list(),
  });

  const { data: summary } = useQuery({
    queryKey: ['ai-accounts-summary'],
    queryFn: () => aiAccountsApi.getSummary(),
  });

  const costByProvider = useMemo(() => {
    if (!accounts) return [];
    const grouped: Record<string, number> = {};
    for (const acc of accounts) {
      const cost =
        Number(acc.totalCostUsd) + Number(acc.subscriptionCostMonthly ?? 0);
      grouped[acc.provider] = (grouped[acc.provider] ?? 0) + cost;
    }
    return Object.entries(grouped)
      .map(([provider, cost]) => ({ provider, cost }))
      .sort((a, b) => b.cost - a.cost);
  }, [accounts]);

  const subscriptionAccounts = useMemo(() => {
    if (!accounts) return [];
    return accounts.filter(
      (a) =>
        a.accountType === 'subscription' &&
        a.status === 'active' &&
        !a.lastUsedAt &&
        a.subscriptionCostMonthly,
    );
  }, [accounts]);

  const wastedMonthlyCost = useMemo(() => {
    return subscriptionAccounts.reduce(
      (sum, a) => sum + Number(a.subscriptionCostMonthly ?? 0),
      0,
    );
  }, [subscriptionAccounts]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cost by Provider */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Cost by Provider')}</CardTitle>
        </CardHeader>
        <CardContent>
          {costByProvider.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No cost data available yet.')}
            </p>
          ) : (
            <div className="space-y-3">
              {costByProvider.map(({ provider, cost }) => {
                const maxCost = costByProvider[0]?.cost ?? 1;
                const pct = maxCost > 0 ? (cost / maxCost) * 100 : 0;
                return (
                  <div key={provider} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <ProviderBadge provider={provider} />
                      <span className="font-medium">
                        {formatCurrency(cost)}
                      </span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Underutilized Licenses Alert */}
      {subscriptionAccounts.length > 0 && (
        <Card className="border-yellow-200 bg-yellow-50 dark:border-yellow-900 dark:bg-yellow-950">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-yellow-700 dark:text-yellow-400">
              <AlertTriangle className="size-5" />
              {t('Underutilized Licenses')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-yellow-700 dark:text-yellow-400 mb-3">
              {subscriptionAccounts.length}{' '}
              {t('subscription(s) have never been used')}.{' '}
              {t('Estimated waste:')}{' '}
              <span className="font-bold">
                {formatCurrency(wastedMonthlyCost)}/mo
              </span>
            </p>
            <div className="space-y-2">
              {subscriptionAccounts.map((account) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="flex items-center gap-2">
                    <ProviderBadge provider={account.provider} />
                    <span>{account.subscriptionPlan}</span>
                    <span className="text-muted-foreground">
                      - {account.displayName}
                    </span>
                  </div>
                  <span className="font-medium text-yellow-700 dark:text-yellow-400">
                    {formatCurrency(Number(account.subscriptionCostMonthly ?? 0))}
                    /mo
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Cost by Developer */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t('Cost by Developer')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!accounts || accounts.filter((a) => a.userId).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No developer assignments yet.')}
            </p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('Developer')}</TableHead>
                    <TableHead>{t('Accounts')}</TableHead>
                    <TableHead className="text-right">
                      {t('Total Cost')}
                    </TableHead>
                    <TableHead className="text-right">
                      {t('Tokens Used')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(() => {
                    const byUser: Record<
                      string,
                      { count: number; cost: number; tokens: number }
                    > = {};
                    for (const acc of accounts ?? []) {
                      if (!acc.userId) continue;
                      if (!byUser[acc.userId])
                        byUser[acc.userId] = { count: 0, cost: 0, tokens: 0 };
                      byUser[acc.userId].count++;
                      byUser[acc.userId].cost +=
                        Number(acc.totalCostUsd) +
                        Number(acc.subscriptionCostMonthly ?? 0);
                      byUser[acc.userId].tokens += Number(acc.totalTokensUsed);
                    }
                    return Object.entries(byUser)
                      .sort(([, a], [, b]) => b.cost - a.cost)
                      .map(([userId, data]) => (
                        <TableRow key={userId}>
                          <TableCell>
                            <Badge variant="outline">
                              {userId.slice(0, 8)}
                            </Badge>
                          </TableCell>
                          <TableCell>{data.count}</TableCell>
                          <TableCell className="text-right">
                            {formatCurrency(data.cost)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatNumber(data.tokens)}
                          </TableCell>
                        </TableRow>
                      ));
                  })()}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// --- Main Page ---
export default function AiAccountsPage() {
  return (
    <div className="flex flex-col w-full">
      <DashboardPageHeader title={t('AI Accounts & Subscriptions')}>
        <div className="flex items-center gap-2">
          <CreditCard className="size-5 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">
            {t('Manage all AI tool accounts, API keys, and subscriptions')}
          </span>
        </div>
      </DashboardPageHeader>

      <div className="flex-grow p-6">
        <SummaryCards />

        <Tabs defaultValue="api-keys">
          <TabsList className="mb-4">
            <TabsTrigger value="api-keys">
              <Key className="size-4 mr-2" />
              {t('API Keys')}
            </TabsTrigger>
            <TabsTrigger value="subscriptions">
              <CreditCard className="size-4 mr-2" />
              {t('Subscriptions')}
            </TabsTrigger>
            <TabsTrigger value="usage">
              <Sparkles className="size-4 mr-2" />
              {t('Usage')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="api-keys">
            <ApiKeysTab />
          </TabsContent>
          <TabsContent value="subscriptions">
            <SubscriptionsTab />
          </TabsContent>
          <TabsContent value="usage">
            <UsageTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export { AiAccountsPage };
