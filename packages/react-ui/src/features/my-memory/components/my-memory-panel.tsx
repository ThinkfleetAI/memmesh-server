import {
  ClawdbotMemoryItem,
  MemoryFeedbackRating,
  MemoryItemType,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Brain,
  Check,
  Loader2,
  Pencil,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

import { myMemoryApi } from '../lib/my-memory-api';

/**
 * "What we remember about you" — the END-USER memory surface.
 *
 * Every other memory screen in this app is an OPERATOR surface: 31 admin
 * pages that answer "what is in the store and is it healthy". None of them
 * answer the question the person the memory is ABOUT actually has, which is
 * "what do you know about me, where did you get it, and how do I fix it".
 * That gap is the whole distance between a memory API and memory that a user
 * would trust.
 *
 * DESIGN RULES, all of which differ from the operator surfaces:
 *
 *   - Provenance is shown, not hidden. Every card says where the memory came
 *     from and when. "You told us this" and "we inferred this" are different
 *     claims and a person is entitled to tell them apart before deciding
 *     whether to correct one.
 *   - Correction is one click from reading. The failure mode of a memory
 *     product is a wrong fact that persists, and the person who can see it is
 *     wrong is the one reading this page.
 *   - No jargon. `status`, `scope`, `importance` and `brainId` are operator
 *     concerns and are deliberately not rendered.
 *
 * SELF-CONTAINED ON PURPOSE. It takes `projectId` and nothing else from the
 * app — no layout, no router, no console chrome — so it can be lifted into an
 * integrator's own product later. What it cannot do yet is authenticate an
 * END USER of that product: `/mine` resolves the caller's chat identity from
 * the platform session, so today this works for a signed-in console user.
 * Embedding it in a third-party app needs an end-user-scoped token, which is
 * a separate piece of work.
 */

export type MyMemoryPanelProps = {
  projectId: string;
  /** Override the heading when embedding under a different brand. */
  title?: string;
  description?: string;
  className?: string;
};

/**
 * How a memory came to exist, said in plain language.
 *
 * The enum values are engineering vocabulary ('extraction', 'inferred') and
 * mean nothing to the person being described. The distinction that matters to
 * them is only ever: did I say this, or did you work it out?
 */
const SOURCE_LABEL: Record<string, string> = {
  user_stated: 'You told us this',
  manual: 'You told us this',
  corrected: 'You corrected this',
  extraction: 'Picked up from a conversation',
  session_memory: 'Picked up from a conversation',
  observational: 'Picked up from a conversation',
  desktop_runner: 'Picked up from a conversation',
  inferred: 'We worked this out',
  admin_created: 'Added by an administrator',
};

function sourceLabel(source: string | null | undefined): string {
  if (!source) return 'Picked up from a conversation';
  return SOURCE_LABEL[source] ?? 'Picked up from a conversation';
}

const TYPE_LABEL: Partial<Record<MemoryItemType, string>> = {
  [MemoryItemType.PREFERENCE]: 'Preference',
  [MemoryItemType.FACT]: 'Fact',
  [MemoryItemType.EVENT]: 'Event',
  [MemoryItemType.RULE]: 'Rule',
  [MemoryItemType.INSIGHT]: 'Insight',
  [MemoryItemType.OBSERVATION]: 'Observation',
  [MemoryItemType.SUMMARY]: 'Summary',
  [MemoryItemType.CORRECTION]: 'Correction',
};

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function MyMemoryPanel({
  projectId,
  title,
  description,
  className,
}: MyMemoryPanelProps) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [rated, setRated] = useState<Record<string, MemoryFeedbackRating>>({});

  const queryKey = ['my-memory', projectId];

  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => myMemoryApi.list(projectId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey });

  const updateMutation = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) =>
      myMemoryApi.update(projectId, id, content),
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast.success(t('Updated'));
    },
    onError: () => toast.error(t('Could not save that change')),
  });

  const forgetMutation = useMutation({
    mutationFn: (id: string) => myMemoryApi.forget(projectId, id),
    onSuccess: () => {
      setConfirmingId(null);
      invalidate();
      toast.success(t('Forgotten'));
    },
    onError: () => toast.error(t('Could not forget that')),
  });

  const rateMutation = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: MemoryFeedbackRating }) =>
      myMemoryApi.rate(projectId, id, rating),
    onSuccess: (_res, variables) => {
      // Optimistic local mark rather than a refetch: the rating counters are
      // not rendered, so the only visible change is this button state.
      setRated((prev) => ({ ...prev, [variables.id]: variables.rating }));
    },
    onError: () => toast.error(t('Could not record that')),
  });

  const memories = useMemo(() => {
    const rows = data ?? [];
    const needle = filter.trim().toLowerCase();
    if (needle.length === 0) return rows;
    return rows.filter(
      (m) =>
        m.content.toLowerCase().includes(needle) ||
        (m.category ?? '').toLowerCase().includes(needle),
    );
  }, [data, filter]);

  const startEdit = (memory: ClawdbotMemoryItem) => {
    setEditingId(memory.id);
    setDraft(memory.content);
  };

  return (
    <div className={className}>
      <div className="flex items-start gap-3 mb-1">
        <Brain className="h-5 w-5 mt-0.5 text-muted-foreground shrink-0" />
        <div>
          <h2 className="text-lg font-semibold">
            {title ?? t('What we remember about you')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {description ??
              t(
                'Everything here shapes the answers you get. Correct anything that is wrong, or forget it entirely.',
              )}
          </p>
        </div>
      </div>

      <div className="relative my-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder={t('Search what we remember')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}

      {isError && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {t('We could not load your memories just now. Try again shortly.')}
          </CardContent>
        </Card>
      )}

      {!isLoading && !isError && memories.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm font-medium">
              {filter.trim().length > 0
                ? t('Nothing matches that search.')
                : t('We have not remembered anything about you yet.')}
            </p>
            {filter.trim().length === 0 && (
              <p className="text-sm text-muted-foreground mt-1">
                {t(
                  'As you use the assistant, anything worth keeping will show up here first.',
                )}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        {memories.map((memory) => {
          const isEditing = editingId === memory.id;
          const isConfirming = confirmingId === memory.id;
          const myRating = rated[memory.id];

          return (
            <Card key={memory.id}>
              <CardContent className="py-4">
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <Textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={3}
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="h-4 w-4 mr-1" />
                        {t('Cancel')}
                      </Button>
                      <Button
                        size="sm"
                        disabled={
                          draft.trim().length === 0 || updateMutation.isPending
                        }
                        onClick={() =>
                          updateMutation.mutate({
                            id: memory.id,
                            content: draft.trim(),
                          })
                        }
                      >
                        {updateMutation.isPending ? (
                          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4 mr-1" />
                        )}
                        {t('Save')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm">{memory.content}</p>

                    <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-muted-foreground">
                      {TYPE_LABEL[memory.type] && (
                        <Badge variant="outline" className="font-normal">
                          {t(TYPE_LABEL[memory.type] as string)}
                        </Badge>
                      )}
                      {memory.category && (
                        <Badge variant="outline" className="font-normal">
                          {memory.category}
                        </Badge>
                      )}
                      <span>{t(sourceLabel(memory.source))}</span>
                      {formatWhen(memory.learnedAt) && (
                        <>
                          <span aria-hidden>·</span>
                          <span>{formatWhen(memory.learnedAt)}</span>
                        </>
                      )}
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center justify-between gap-2 mt-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2">
                        <span className="text-xs">
                          {t('Forget this permanently?')}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmingId(null)}
                          >
                            {t('Keep')}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={forgetMutation.isPending}
                            onClick={() => forgetMutation.mutate(memory.id)}
                          >
                            {forgetMutation.isPending && (
                              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                            )}
                            {t('Forget')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 mt-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => startEdit(memory)}
                        >
                          <Pencil className="h-4 w-4 mr-1" />
                          {t('Correct')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmingId(memory.id)}
                        >
                          <Trash2 className="h-4 w-4 mr-1" />
                          {t('Forget')}
                        </Button>
                        <div className="ml-auto flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t('This is right')}
                            aria-pressed={myRating === MemoryFeedbackRating.POSITIVE}
                            className={
                              myRating === MemoryFeedbackRating.POSITIVE
                                ? 'text-emerald-600'
                                : undefined
                            }
                            onClick={() =>
                              rateMutation.mutate({
                                id: memory.id,
                                rating: MemoryFeedbackRating.POSITIVE,
                              })
                            }
                          >
                            <ThumbsUp className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t('This is wrong')}
                            aria-pressed={myRating === MemoryFeedbackRating.NEGATIVE}
                            className={
                              myRating === MemoryFeedbackRating.NEGATIVE
                                ? 'text-rose-600'
                                : undefined
                            }
                            onClick={() =>
                              rateMutation.mutate({
                                id: memory.id,
                                rating: MemoryFeedbackRating.NEGATIVE,
                              })
                            }
                          >
                            <ThumbsDown className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
