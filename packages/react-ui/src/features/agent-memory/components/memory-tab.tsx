import {
  ClawdbotMemoryItem,
  MemoryItemType,
  MemoryScope,
  MemoryStatus,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Brain,
  Check,
  Loader2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import { agentMemoryApi } from '../lib/agent-memory-api';

/**
 * "What does the agent remember?" surface for operators. Lists every
 * memory item the agent has stored for this chatbot, lets the operator
 * approve pending items, edit incorrect content, or delete obsolete
 * entries. Filters by status / scope / type.
 *
 * Memory population is automatic — the engine writes items as the agent
 * learns from conversations. This UI is a review surface, not a creation
 * surface (admin tools handle direct creation when needed).
 */

const STATUS_LABEL: Record<MemoryStatus, string> = {
  [MemoryStatus.PENDING]: 'Pending review',
  [MemoryStatus.CONFIRMED]: 'Confirmed',
  [MemoryStatus.REJECTED]: 'Rejected',
  [MemoryStatus.SUPERSEDED]: 'Superseded',
};

const STATUS_COLOR: Record<MemoryStatus, string> = {
  [MemoryStatus.PENDING]: 'bg-amber-100 text-amber-900 border-amber-300',
  [MemoryStatus.CONFIRMED]: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  [MemoryStatus.REJECTED]: 'bg-rose-100 text-rose-900 border-rose-300',
  [MemoryStatus.SUPERSEDED]: 'bg-slate-100 text-slate-700 border-slate-300',
};

const TYPE_EMOJI: Record<MemoryItemType, string> = {
  [MemoryItemType.FACT]: '📌',
  [MemoryItemType.PREFERENCE]: '⭐',
  [MemoryItemType.EVENT]: '📅',
  [MemoryItemType.INSIGHT]: '💡',
  [MemoryItemType.OBSERVATION]: '👁️',
  [MemoryItemType.RULE]: '📏',
  [MemoryItemType.CORRECTION]: '✏️',
  [MemoryItemType.SUMMARY]: '📝',
  [MemoryItemType.PROCEDURE]: '🧭',
  [MemoryItemType.FAILURE]: '🚫',
  [MemoryItemType.CHECKLIST]: '☑️',
  [MemoryItemType.DECOMPOSITION]: '🪜',
  [MemoryItemType.BEHAVIOR_PATTERN]: '🔁',
  [MemoryItemType.CONSENT]: '🛑',
  [MemoryItemType.IDEA]: '💭',
  // The raw reasoning a procedure (🧭) is induced from — a footprint, not a map.
  [MemoryItemType.REASONING_TRACE]: '👣',
};

export function MemoryTab({
  projectId,
  chatbotId,
}: {
  projectId: string;
  chatbotId: string;
}) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<MemoryStatus | 'all'>('all');
  const [scopeFilter, setScopeFilter] = useState<MemoryScope | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<MemoryItemType | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<string>('');

  const queryKey = ['agent-memory', projectId, chatbotId, statusFilter, scopeFilter, typeFilter];

  const { data: items, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      agentMemoryApi.list(projectId, chatbotId, {
        status: statusFilter === 'all' ? undefined : statusFilter,
        scope: scopeFilter === 'all' ? undefined : scopeFilter,
        type: typeFilter === 'all' ? undefined : typeFilter,
        limit: 100,
      }),
    enabled: !!chatbotId,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['agent-memory', projectId, chatbotId] });

  const confirmMutation = useMutation({
    mutationFn: ({ memoryId, status }: { memoryId: string; status: MemoryStatus }) =>
      agentMemoryApi.confirm(projectId, chatbotId, memoryId, status),
    onSuccess: (_, vars) => {
      invalidate();
      toast.success(
        vars.status === MemoryStatus.CONFIRMED
          ? t('Memory confirmed — the agent will use this in future conversations.')
          : t('Memory rejected — the agent will not use this.'),
      );
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : t('Action failed'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ memoryId, content }: { memoryId: string; content: string }) =>
      agentMemoryApi.update(projectId, chatbotId, memoryId, { content }),
    onSuccess: () => {
      invalidate();
      setEditingId(null);
      setDraft('');
      toast.success(t('Memory updated'));
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : t('Update failed'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (memoryId: string) => agentMemoryApi.remove(projectId, chatbotId, memoryId),
    onSuccess: () => {
      invalidate();
      toast.success(t('Memory deleted'));
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : t('Delete failed'));
    },
  });

  const startEdit = (item: ClawdbotMemoryItem) => {
    setEditingId(item.id);
    setDraft(item.content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft('');
  };

  const list = items ?? [];
  const pendingCount = list.filter((m) => m.status === MemoryStatus.PENDING).length;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Brain className="size-4" />
            {t('What this agent remembers')}
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            {t(
              'The agent automatically records facts, preferences, and observations from conversations. Review pending memories below and approve the ones it should use going forward.',
            )}
          </p>
        </div>
        {pendingCount > 0 && (
          <Badge className="bg-amber-100 text-amber-900 border-amber-300">
            {t('{n} pending review', { n: pendingCount })}
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Label className="text-xs text-muted-foreground">{t('Status')}</Label>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as MemoryStatus | 'all')}>
            <SelectTrigger className="w-[160px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All')}</SelectItem>
              <SelectItem value={MemoryStatus.PENDING}>{t('Pending review')}</SelectItem>
              <SelectItem value={MemoryStatus.CONFIRMED}>{t('Confirmed')}</SelectItem>
              <SelectItem value={MemoryStatus.REJECTED}>{t('Rejected')}</SelectItem>
              <SelectItem value={MemoryStatus.SUPERSEDED}>{t('Superseded')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-1.5">
          <Label className="text-xs text-muted-foreground">{t('Scope')}</Label>
          <Select value={scopeFilter} onValueChange={(v) => setScopeFilter(v as MemoryScope | 'all')}>
            <SelectTrigger className="w-[150px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All')}</SelectItem>
              <SelectItem value={MemoryScope.AGENT}>{t('Agent-level')}</SelectItem>
              <SelectItem value={MemoryScope.USER}>{t('User-level')}</SelectItem>
              <SelectItem value={MemoryScope.SESSION}>{t('Session-level')}</SelectItem>
              <SelectItem value={MemoryScope.PROJECT}>{t('Project-level')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-1.5">
          <Label className="text-xs text-muted-foreground">{t('Type')}</Label>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as MemoryItemType | 'all')}>
            <SelectTrigger className="w-[150px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All')}</SelectItem>
              {Object.values(MemoryItemType).map((mt) => (
                <SelectItem key={mt} value={mt}>
                  {TYPE_EMOJI[mt]} {mt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground space-y-2">
            <Brain className="size-8 mx-auto text-muted-foreground/40" />
            <div>
              {t(
                statusFilter === 'all' && scopeFilter === 'all' && typeFilter === 'all'
                  ? "This agent hasn't recorded any memories yet. As it talks with customers, it'll start saving facts and preferences here for your review."
                  : 'No memories match the current filters.',
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {list.map((item) => {
            const isEditing = editingId === item.id;
            const created = new Date(item.created).toLocaleDateString();
            return (
              <Card key={item.id}>
                <CardContent className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-base leading-none">
                        {TYPE_EMOJI[item.type as MemoryItemType] ?? '•'}
                      </span>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {item.type}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {item.scope}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${STATUS_COLOR[item.status as MemoryStatus] ?? ''}`}
                      >
                        {STATUS_LABEL[item.status as MemoryStatus] ?? item.status}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        · {t('importance')} {item.importance}/10 · {created}
                      </span>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <Textarea
                        rows={3}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        className="text-sm"
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => updateMutation.mutate({ memoryId: item.id, content: draft.trim() })}
                          disabled={updateMutation.isPending || draft.trim().length === 0 || draft === item.content}
                        >
                          {updateMutation.isPending ? <Loader2 className="size-3 mr-1 animate-spin" /> : null}
                          {t('Save')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={cancelEdit}>
                          {t('Cancel')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm whitespace-pre-wrap">{item.content}</div>
                  )}

                  {!isEditing && (
                    <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                      {item.status === MemoryStatus.PENDING && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                            onClick={() =>
                              confirmMutation.mutate({ memoryId: item.id, status: MemoryStatus.CONFIRMED })
                            }
                            disabled={confirmMutation.isPending}
                          >
                            <Check className="size-3" />
                            {t('Approve')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
                            onClick={() =>
                              confirmMutation.mutate({ memoryId: item.id, status: MemoryStatus.REJECTED })
                            }
                            disabled={confirmMutation.isPending}
                          >
                            <X className="size-3" />
                            {t('Reject')}
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs gap-1"
                        onClick={() => startEdit(item)}
                      >
                        <Pencil className="size-3" />
                        {t('Edit')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs gap-1 text-rose-700 hover:bg-rose-50"
                        onClick={() => {
                          if (window.confirm(t('Delete this memory? This cannot be undone.'))) {
                            deleteMutation.mutate(item.id);
                          }
                        }}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="size-3" />
                        {t('Delete')}
                      </Button>
                      {item.source && (
                        <span className="ml-auto text-[10px] text-muted-foreground">
                          {t('source')}: {item.source}
                        </span>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
