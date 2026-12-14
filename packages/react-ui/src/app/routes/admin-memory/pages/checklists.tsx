import {
  ChecklistMemoryMetadata,
  ClawdbotMemoryItem,
  MemoryItemType,
  MemoryScope,
  Permission,
  renderChecklistContent,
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

type CheckDraft = { text: string; rationale: string };

const LIST_PARAMS: MemoryListParams = {
  type: MemoryItemType.CHECKLIST,
  limit: 50,
};

export function ChecklistsContent() {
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
  const [purpose, setPurpose] = useState('');
  const [whenToUse, setWhenToUse] = useState('');
  const [category, setCategory] = useState('');
  const [checks, setChecks] = useState<CheckDraft[]>([
    { text: '', rationale: '' },
  ]);

  const metadata: ChecklistMemoryMetadata = useMemo(
    () => ({
      purpose,
      whenToUse: whenToUse || undefined,
      checks: checks
        .filter((c) => c.text.trim())
        .map((c) => ({
          text: c.text.trim(),
          rationale: c.rationale.trim() || undefined,
        })),
    }),
    [purpose, whenToUse, checks],
  );

  const canSave =
    canWrite && purpose.trim().length > 0 && metadata.checks.length > 0;
  const preview = canSave ? renderChecklistContent(metadata) : '';

  const reset = () => {
    setEditingId(null);
    setPurpose('');
    setWhenToUse('');
    setCategory('');
    setChecks([{ text: '', rationale: '' }]);
  };

  const startEdit = (item: ClawdbotMemoryItem) => {
    const meta = (item.metadata ?? {}) as Partial<ChecklistMemoryMetadata>;
    setEditingId(item.id);
    setPurpose(meta.purpose ?? '');
    setWhenToUse(meta.whenToUse ?? '');
    setCategory(item.category ?? '');
    setChecks(
      meta.checks && meta.checks.length > 0
        ? meta.checks.map((c) => ({ text: c.text, rationale: c.rationale ?? '' }))
        : [{ text: '', rationale: '' }],
    );
  };

  const save = useMutation({
    mutationFn: () => {
      const content = renderChecklistContent(metadata);
      return editingId
        ? adminMemoryApi.update(projectId, editingId, {
            content,
            category: category.trim() || undefined,
            metadata,
          })
        : adminMemoryApi.create(projectId, {
            type: MemoryItemType.CHECKLIST,
            content,
            category: category.trim() || undefined,
            scope: MemoryScope.PROJECT,
            importance: 7,
            metadata,
          });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-memory'] });
      toast.success(editingId ? t('Checklist updated') : t('Checklist saved'));
      reset();
    },
    onError: () => toast.error(t('Could not save the checklist')),
  });

  return (
    <>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">{t('Checklists')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Author a verification checklist — a memory-supplied critic the model checks its own output against before answering. Retrieved for a class of task and injected as explicit checks.',
          )}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? t('Edit checklist') : t('New checklist')}
            </CardTitle>
            <CardDescription>
              {t('Checks become an injectable "verify this" block.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t('Purpose — what class of work this verifies')}
              value={purpose}
              disabled={!canWrite}
              onChange={(e) => setPurpose(e.target.value)}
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
              <div className="text-sm font-medium">{t('Checks')}</div>
              {checks.map((check, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2 text-xs text-muted-foreground w-4">
                    {i + 1}
                  </span>
                  <div className="flex-1 space-y-1">
                    <Input
                      placeholder={t('Check — what to verify')}
                      value={check.text}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setChecks((prev) =>
                          prev.map((c, j) =>
                            j === i ? { ...c, text: e.target.value } : c,
                          ),
                        )
                      }
                    />
                    <Input
                      className="h-7 text-xs"
                      placeholder={t('Why this check matters (optional)')}
                      value={check.rationale}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setChecks((prev) =>
                          prev.map((c, j) =>
                            j === i ? { ...c, rationale: e.target.value } : c,
                          ),
                        )
                      }
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={!canWrite || checks.length === 1}
                    onClick={() =>
                      setChecks((prev) => prev.filter((_, j) => j !== i))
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
                  setChecks((prev) => [...prev, { text: '', rationale: '' }])
                }
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t('Add check')}
              </Button>
            </div>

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
                    ? t('Update checklist')
                    : t('Save checklist')}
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
                {t('Add a purpose and at least one check to see the preview.')}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">{t('Existing checklists')}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
          ) : existing.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No checklists yet.')}
            </p>
          ) : (
            <div className="space-y-2">
              {existing.map((c) => (
                <div key={c.id} className="rounded-md border px-3 py-2">
                  <div className="mb-1 flex items-center gap-2">
                    {c.category && (
                      <Badge variant="outline" className="text-xs">
                        {c.category}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground capitalize">
                      {c.scope}
                    </span>
                    <div className="flex-1" />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={!canWrite}
                      onClick={() => startEdit(c)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {c.content.slice(0, 240)}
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

export default function MemoryChecklistsPage() {
  return (
    <AdminMemoryShell>
      <ChecklistsContent />
    </AdminMemoryShell>
  );
}
