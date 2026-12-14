import {
  DEFAULT_PRECEDENCE_POLICY,
  MemoryPrecedencePolicy,
  MemoryProvenanceTier,
  MemoryScope,
  Permission,
  PrecedenceCandidate,
  resolveMemoryPrecedence,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { memoryPrecedenceApi } from '@/features/admin-memory/lib/memory-precedence-api';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

const TIER_LABELS: Record<MemoryProvenanceTier, string> = {
  [MemoryProvenanceTier.HUMAN_VERIFIED]: 'Human-verified',
  [MemoryProvenanceTier.LOCAL]: 'Local',
  [MemoryProvenanceTier.LICENSED_BRAIN]: 'Licensed brain',
  [MemoryProvenanceTier.BASE]: 'Base',
};

const ALL_TIERS = Object.values(MemoryProvenanceTier);

function move<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** One sample candidate per tier — feeds the live resolution preview. */
function previewCandidates(
  order: MemoryProvenanceTier[],
): PrecedenceCandidate[] {
  return order.map((tier) => ({
    id: tier,
    tier,
    scope: MemoryScope.PROJECT,
    category: 'sample-topic',
    confidence: 0.7,
    learnedAt: '2026-01-01T00:00:00.000Z',
  }));
}

export default function MemoryPrecedencePage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  const queryClient = useQueryClient();
  const queryKey = ['memory-precedence', projectId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => memoryPrecedenceApi.get(projectId),
  });

  const [draft, setDraft] = useState<MemoryPrecedencePolicy>(
    DEFAULT_PRECEDENCE_POLICY,
  );
  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const save = useMutation({
    mutationFn: () => memoryPrecedenceApi.save(projectId, draft),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, saved);
      toast.success(t('Precedence policy saved'));
    },
    onError: () => toast.error(t('Could not save the precedence policy')),
  });

  // Any tier missing from defaultOrder ranks last; show it so the ladder is
  // always complete and reorderable.
  const order: MemoryProvenanceTier[] = [
    ...draft.defaultOrder.filter((tier) => ALL_TIERS.includes(tier)),
    ...ALL_TIERS.filter((tier) => !draft.defaultOrder.includes(tier)),
  ];

  const preview = resolveMemoryPrecedence(previewCandidates(order), {
    ...draft,
    defaultOrder: order,
  });

  const setOrder = (next: MemoryProvenanceTier[]) =>
    setDraft((d) => ({ ...d, defaultOrder: next }));

  return (
    <AdminMemoryShell>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">{t('Memory Precedence')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Decide which memory the LLM trusts when two disagree — before ingested brains sit alongside your own memory.',
          )}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('Trust ladder')}</CardTitle>
            <CardDescription>
              {t(
                'Strongest tier first. Tiers lower in the list lose conflicts.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {order.map((tier, i) => (
              <div
                key={tier}
                className="flex items-center justify-between rounded-md border px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground w-5">
                    {i + 1}
                  </span>
                  <span className="text-sm font-medium">
                    {t(TIER_LABELS[tier])}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={!canManagePolicy || i === 0}
                    onClick={() => setOrder(move(order, i, i - 1))}
                  >
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={!canManagePolicy || i === order.length - 1}
                    onClick={() => setOrder(move(order, i, i + 1))}
                  >
                    <ArrowDown className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between pt-2">
              <div>
                <div className="text-sm font-medium">
                  {t('Nearer scope wins ties')}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t(
                    'Within a tier, a more specific scope (session > user > … > platform) wins.',
                  )}
                </div>
              </div>
              <Switch
                checked={draft.scopeNearestWins}
                disabled={!canManagePolicy}
                onCheckedChange={(v) =>
                  setDraft((d) => ({ ...d, scopeNearestWins: v }))
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('Category overrides')}
            </CardTitle>
            <CardDescription>
              {t(
                'Per-category exceptions to the ladder (e.g. clinical-dosage → licensed brain wins). Category-level only.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {draft.overrides.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t('No overrides — the trust ladder applies everywhere.')}
              </p>
            )}
            {draft.overrides.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  className="h-8"
                  placeholder={t('category')}
                  value={o.category}
                  disabled={!canManagePolicy}
                  onChange={(e) =>
                    setDraft((d) => {
                      const overrides = [...d.overrides];
                      overrides[i] = {
                        ...overrides[i],
                        category: e.target.value,
                      };
                      return { ...d, overrides };
                    })
                  }
                />
                <Select
                  value={o.winningTier}
                  disabled={!canManagePolicy}
                  onValueChange={(v) =>
                    setDraft((d) => {
                      const overrides = [...d.overrides];
                      overrides[i] = {
                        ...overrides[i],
                        winningTier: v as MemoryProvenanceTier,
                      };
                      return { ...d, overrides };
                    })
                  }
                >
                  <SelectTrigger className="h-8 w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_TIERS.map((tier) => (
                      <SelectItem key={tier} value={tier}>
                        {t(TIER_LABELS[tier])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={!canManagePolicy}
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      overrides: d.overrides.filter((_, j) => j !== i),
                    }))
                  }
                >
                  <Trash2 className="size-3.5 text-red-500" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              disabled={!canManagePolicy}
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  overrides: [
                    ...d.overrides,
                    { category: '', winningTier: MemoryProvenanceTier.LOCAL },
                  ],
                }))
              }
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {t('Add override')}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">{t('Resolution preview')}</CardTitle>
          <CardDescription>
            {t(
              'For one memory per tier that all disagree on the same topic, this is the winner under the current policy.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t('Winner:')}</span>
            <Badge variant="default">
              {t(TIER_LABELS[preview.winner.tier])}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {t('decided by')} {preview.reason}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="mt-4 flex items-center gap-2">
        {!canManagePolicy && (
          <span className="text-xs text-muted-foreground">
            {t('Read-only — precedence requires the Memory Steward role.')}
          </span>
        )}
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          disabled={!canManagePolicy || save.isPending}
          onClick={() => setDraft(DEFAULT_PRECEDENCE_POLICY)}
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          {t('Reset to defaults')}
        </Button>
        <Button
          size="sm"
          disabled={!canManagePolicy || isLoading || save.isPending}
          onClick={() => save.mutate()}
        >
          <Save className="mr-1.5 h-3.5 w-3.5" />
          {save.isPending ? t('Saving…') : t('Save policy')}
        </Button>
      </div>
    </AdminMemoryShell>
  );
}
