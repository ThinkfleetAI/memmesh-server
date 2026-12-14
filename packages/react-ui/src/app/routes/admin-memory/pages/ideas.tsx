import {
  ClawdbotMemoryItem,
  MemoryItemType,
  MemoryScope,
  MemoryStatus,
  Permission,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowUp, Lightbulb, Plus, X } from 'lucide-react';
import { useState } from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import {
  adminMemoryApi,
  MemoryListParams,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

// Only PENDING/CONFIRMED ideas — dismissing sets REJECTED, which drops off here.
const LIST_PARAMS: MemoryListParams = {
  type: MemoryItemType.IDEA,
  limit: 100,
};

export function IdeasContent() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_MEMORY);
  const queryClient = useQueryClient();

  const { data: ideas = [], isLoading } = adminMemoryHooks.useList(
    projectId,
    LIST_PARAMS,
  );

  const [draft, setDraft] = useState('');

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['admin-memory'] });

  // Promote = this idea is real, keep it as durable knowledge → re-type to fact.
  const promote = useMutation({
    mutationFn: (id: string) =>
      adminMemoryApi.update(projectId, id, { type: MemoryItemType.FACT }),
    onSuccess: () => {
      invalidate();
      toast.success(t('Promoted to a fact'));
    },
    onError: () => toast.error(t('Could not promote the idea')),
  });

  // Dismiss = not worth keeping → reject (drops out of the pending lane).
  const dismiss = useMutation({
    mutationFn: (id: string) =>
      adminMemoryApi.confirm(projectId, id, MemoryStatus.REJECTED),
    onSuccess: () => {
      invalidate();
      toast.success(t('Idea dismissed'));
    },
    onError: () => toast.error(t('Could not dismiss the idea')),
  });

  const capture = useMutation({
    mutationFn: () =>
      adminMemoryApi.create(projectId, {
        type: MemoryItemType.IDEA,
        content: draft.trim(),
        scope: MemoryScope.PROJECT,
        // Ideas are wishes, not knowledge — keep them low so they never outrank
        // facts in recall until the user promotes one.
        importance: 3,
      }),
    onSuccess: () => {
      invalidate();
      toast.success(t('Idea captured'));
      setDraft('');
    },
    onError: () => toast.error(t('Could not capture the idea')),
  });

  const startedAt = (item: ClawdbotMemoryItem) =>
    item.created ? new Date(item.created).toLocaleDateString() : '';

  return (
    <>
      <div className="mb-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Lightbulb className="h-5 w-5 text-amber-500" />
          {t('Ideas')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Aspirations and intents the engine picked up from conversation — "we should…", "it\'d be nice if…", "someday". A backlog of wishes, kept separate from facts. Promote the ones worth keeping; dismiss the rest.',
          )}
        </p>
      </div>

      {/* Manual capture — the engine derives most, but you can add one directly. */}
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">{t('Capture an idea')}</CardTitle>
          <CardDescription>
            {t(
              'Jot down something you might want to do — it lands in the backlog, not your facts.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Textarea
            rows={2}
            placeholder={t(
              'e.g. we might want offline mode in the app someday',
            )}
            value={draft}
            disabled={!canWrite}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={!canWrite || !draft.trim() || capture.isPending}
              onClick={() => capture.mutate()}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {capture.isPending ? t('Adding…') : t('Add idea')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Idea backlog')}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
          ) : ideas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t(
                "No ideas yet. As you talk about things you might build or do, they'll collect here.",
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {ideas.map((idea) => (
                <div
                  key={idea.id}
                  className="flex items-start gap-3 rounded-md border px-3 py-2"
                >
                  <span className="mt-0.5 text-base" aria-hidden>
                    💭
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground">{idea.content}</p>
                    <div className="mt-1 flex items-center gap-2">
                      {idea.category && (
                        <Badge variant="outline" className="text-xs">
                          {idea.category}
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {startedAt(idea)}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 text-emerald-600"
                      disabled={!canWrite || promote.isPending}
                      onClick={() => promote.mutate(idea.id)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      {t('Promote')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground"
                      disabled={!canWrite || dismiss.isPending}
                      onClick={() => dismiss.mutate(idea.id)}
                      title={t('Dismiss')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function MemoryIdeasPage() {
  return (
    <AdminMemoryShell>
      <IdeasContent />
    </AdminMemoryShell>
  );
}
