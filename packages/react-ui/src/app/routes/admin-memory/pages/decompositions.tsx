import {
  ClawdbotMemoryItem,
  DecompositionMemoryMetadata,
  MemoryItemType,
  MemoryScope,
  Permission,
  renderDecompositionContent,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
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
  adminMemoryApi,
  MemoryListParams,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

type SubProblemDraft = { text: string; hint: string };

const LIST_PARAMS: MemoryListParams = {
  type: MemoryItemType.DECOMPOSITION,
  limit: 50,
};

export function DecompositionsContent() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_MEMORY);
  const queryClient = useQueryClient();

  const { data: existing = [], isLoading } = adminMemoryHooks.useList(
    projectId,
    LIST_PARAMS,
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [whenToUse, setWhenToUse] = useState('');
  const [category, setCategory] = useState('');
  const [synthesis, setSynthesis] = useState('');
  const [subProblems, setSubProblems] = useState<SubProblemDraft[]>([
    { text: '', hint: '' },
  ]);

  const metadata: DecompositionMemoryMetadata = useMemo(
    () => ({
      goal,
      whenToUse: whenToUse || undefined,
      subProblems: subProblems
        .filter((s) => s.text.trim())
        .map((s) => ({ text: s.text.trim(), hint: s.hint.trim() || undefined })),
      synthesis: synthesis || undefined,
    }),
    [goal, whenToUse, subProblems, synthesis],
  );

  const canSave =
    canWrite && goal.trim().length > 0 && metadata.subProblems.length > 0;
  const preview = canSave ? renderDecompositionContent(metadata) : '';

  const reset = () => {
    setEditingId(null);
    setGoal('');
    setWhenToUse('');
    setCategory('');
    setSynthesis('');
    setSubProblems([{ text: '', hint: '' }]);
  };

  const startEdit = (item: ClawdbotMemoryItem) => {
    const meta = (item.metadata ?? {}) as Partial<DecompositionMemoryMetadata>;
    setEditingId(item.id);
    setGoal(meta.goal ?? '');
    setWhenToUse(meta.whenToUse ?? '');
    setCategory(item.category ?? '');
    setSynthesis(meta.synthesis ?? '');
    setSubProblems(
      meta.subProblems && meta.subProblems.length > 0
        ? meta.subProblems.map((s) => ({ text: s.text, hint: s.hint ?? '' }))
        : [{ text: '', hint: '' }],
    );
  };

  const save = useMutation({
    mutationFn: () => {
      const content = renderDecompositionContent(metadata);
      return editingId
        ? adminMemoryApi.update(projectId, editingId, {
            content,
            category: category.trim() || undefined,
            metadata,
          })
        : adminMemoryApi.create(projectId, {
            type: MemoryItemType.DECOMPOSITION,
            content,
            category: category.trim() || undefined,
            scope: MemoryScope.PROJECT,
            importance: 7,
            metadata,
          });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-memory'] });
      toast.success(editingId ? t('Decomposition updated') : t('Decomposition saved'));
      reset();
    },
    onError: () => toast.error(t('Could not save the decomposition')),
  });

  return (
    <>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">{t('Decompositions')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Author a reasoning scaffold — how to break a class of question into the sub-problems to resolve first, then synthesize. Retrieved and injected so a cheaper model decomposes instead of answering in one leap.',
          )}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? t('Edit decomposition') : t('New decomposition')}
            </CardTitle>
            <CardDescription>
              {t('Sub-problems become an injectable "break it down" scaffold.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t('Goal — the class of question this breaks down')}
              value={goal}
              disabled={!canWrite}
              onChange={(e) => setGoal(e.target.value)}
            />
            <Input
              placeholder={t('When to use it (optional)')}
              value={whenToUse}
              disabled={!canWrite}
              onChange={(e) => setWhenToUse(e.target.value)}
            />
            <Input
              placeholder={t('Category (optional) — used as the heading')}
              value={category}
              disabled={!canWrite}
              onChange={(e) => setCategory(e.target.value)}
            />

            <div className="space-y-2">
              <div className="text-sm font-medium">{t('Sub-problems')}</div>
              {subProblems.map((sp, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2 text-xs text-muted-foreground w-4">
                    {i + 1}
                  </span>
                  <div className="flex-1 space-y-1">
                    <Input
                      placeholder={t('Sub-problem to resolve')}
                      value={sp.text}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setSubProblems((prev) =>
                          prev.map((s, j) =>
                            j === i ? { ...s, text: e.target.value } : s,
                          ),
                        )
                      }
                    />
                    <Input
                      className="h-7 text-xs"
                      placeholder={t('Hint — how/where to resolve it (optional)')}
                      value={sp.hint}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setSubProblems((prev) =>
                          prev.map((s, j) =>
                            j === i ? { ...s, hint: e.target.value } : s,
                          ),
                        )
                      }
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={!canWrite || subProblems.length === 1}
                    onClick={() =>
                      setSubProblems((prev) => prev.filter((_, j) => j !== i))
                    }
                  >
                    <Trash2 className="size-3.5 text-red-500" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                disabled={!canWrite}
                onClick={() =>
                  setSubProblems((prev) => [...prev, { text: '', hint: '' }])
                }
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t('Add sub-problem')}
              </Button>
            </div>

            <Input
              placeholder={t('Synthesis (optional) — how to combine the answers')}
              value={synthesis}
              disabled={!canWrite}
              onChange={(e) => setSynthesis(e.target.value)}
            />

            <div className="flex items-center gap-2 pt-1">
              {!canWrite && (
                <span className="text-xs text-muted-foreground">
                  {t('Read-only — authoring requires write access.')}
                </span>
              )}
              <div className="flex-1" />
              {editingId && (
                <Button variant="ghost" size="sm" onClick={reset}>
                  <X className="mr-1.5 h-3.5 w-3.5" />
                  {t('Cancel')}
                </Button>
              )}
              <Button
                size="sm"
                disabled={!canSave || save.isPending}
                onClick={() => save.mutate()}
              >
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {save.isPending
                  ? t('Saving…')
                  : editingId
                    ? t('Update decomposition')
                    : t('Save decomposition')}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('Preview')}</CardTitle>
            <CardDescription>
              {t('Exactly what gets injected into the model.')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {preview ? (
              <pre className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">
                {preview}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('Add a goal and at least one sub-problem to see the preview.')}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">
            {t('Existing decompositions')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
          ) : existing.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No decompositions yet.')}
            </p>
          ) : (
            <div className="space-y-2">
              {existing.map((d) => (
                <div key={d.id} className="rounded-md border px-3 py-2">
                  <div className="mb-1 flex items-center gap-2">
                    {d.category && (
                      <Badge variant="outline" className="text-xs">
                        {d.category}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground capitalize">
                      {d.scope}
                    </span>
                    <div className="flex-1" />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={!canWrite}
                      onClick={() => startEdit(d)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {d.content.slice(0, 240)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function MemoryDecompositionsPage() {
  return (
    <AdminMemoryShell>
      <DecompositionsContent />
    </AdminMemoryShell>
  );
}
