import {
  ClawdbotMemoryItem,
  MemoryItemType,
  MemoryScope,
  Permission,
  ProceduralMemoryMetadata,
  renderProcedureContent,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { AdminMemoryShell } from '../shell';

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
import { Textarea } from '@/components/ui/textarea';
import { ProcedureMatchPanel } from '@/features/admin-memory/components/procedure-match-panel';
import {
  adminMemoryApi,
  MemoryListParams,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

// `tool` is what makes a step replayable rather than merely readable — the
// same field induction carries through from the traces a step was distilled
// from. Editable here so a hand-authored procedure can be as executable as an
// induced one.
type StepDraft = { text: string; pitfall: string; tool: string };

const LIST_PARAMS: MemoryListParams = {
  type: MemoryItemType.PROCEDURE,
  limit: 50,
};

export function ProceduresContent() {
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
  const [steps, setSteps] = useState<StepDraft[]>([
    { text: '', pitfall: '', tool: '' },
  ]);
  const [failureModes, setFailureModes] = useState('');

  const metadata: ProceduralMemoryMetadata = useMemo(
    () => ({
      goal,
      whenToUse: whenToUse || undefined,
      steps: steps
        .filter((s) => s.text.trim())
        .map((s) => ({
          text: s.text.trim(),
          pitfall: s.pitfall.trim() || undefined,
          tool: s.tool.trim() || undefined,
        })),
      failureModes: failureModes
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean),
    }),
    [goal, whenToUse, steps, failureModes],
  );

  const canSave =
    canWrite && goal.trim().length > 0 && metadata.steps.length > 0;
  const preview = canSave ? renderProcedureContent(metadata) : '';

  const reset = () => {
    setEditingId(null);
    setGoal('');
    setWhenToUse('');
    setCategory('');
    setSteps([{ text: '', pitfall: '', tool: '' }]);
    setFailureModes('');
  };

  const startEdit = (item: ClawdbotMemoryItem) => {
    const meta = (item.metadata ?? {}) as Partial<ProceduralMemoryMetadata>;
    setEditingId(item.id);
    setGoal(meta.goal ?? '');
    setWhenToUse(meta.whenToUse ?? '');
    setCategory(item.category ?? '');
    setSteps(
      meta.steps && meta.steps.length > 0
        ? meta.steps.map((s) => ({
            text: s.text,
            pitfall: s.pitfall ?? '',
            tool: s.tool ?? '',
          }))
        : [{ text: '', pitfall: '', tool: '' }],
    );
    setFailureModes((meta.failureModes ?? []).join('\n'));
  };

  const save = useMutation({
    mutationFn: () => {
      const content = renderProcedureContent(metadata);
      return editingId
        ? adminMemoryApi.update(projectId, editingId, {
            content,
            category: category.trim() || undefined,
            metadata,
          })
        : adminMemoryApi.create(projectId, {
            type: MemoryItemType.PROCEDURE,
            content,
            category: category.trim() || undefined,
            scope: MemoryScope.PROJECT,
            importance: 7,
            metadata,
          });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-memory'] });
      toast.success(editingId ? t('Procedure updated') : t('Procedure saved'));
      reset();
    },
    onError: () => toast.error(t('Could not save the procedure')),
  });

  return (
    <>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">{t('Procedures')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Author how a job is done here — goal, steps, and pitfalls. Procedures are injected as how-to exemplars so a cheaper model reasons better on-domain.',
          )}
        </p>
      </div>

      {/* Authoring a procedure and knowing it will FIRE are different things:
          matching reads the `when to use` trigger, so a procedure whose trigger
          never fits the real phrasing sits in the library looking correct and
          silently never appears. This is the only place that can be checked. */}
      <div className="mb-4">
        <ProcedureMatchPanel projectId={projectId} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? t('Edit procedure') : t('New procedure')}
            </CardTitle>
            <CardDescription>
              {t('Steps and pitfalls become an injectable how-to block.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t('Goal — what this procedure accomplishes')}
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
              <div className="text-sm font-medium">{t('Steps')}</div>
              {steps.map((step, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2 text-xs text-muted-foreground w-4">
                    {i + 1}
                  </span>
                  <div className="flex-1 space-y-1">
                    <Input
                      placeholder={t('Step')}
                      value={step.text}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, j) =>
                            j === i ? { ...s, text: e.target.value } : s,
                          ),
                        )
                      }
                    />
                    <div className="flex gap-1">
                      <Input
                        className="h-7 text-xs"
                        placeholder={t('Pitfall for this step (optional)')}
                        value={step.pitfall}
                        disabled={!canWrite}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((s, j) =>
                              j === i ? { ...s, pitfall: e.target.value } : s,
                            ),
                          )
                        }
                      />
                      <Input
                        className="h-7 w-40 text-xs font-mono"
                        placeholder={t('Tool (optional)')}
                        value={step.tool}
                        disabled={!canWrite}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((s, j) =>
                              j === i ? { ...s, tool: e.target.value } : s,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={!canWrite || steps.length === 1}
                    onClick={() =>
                      setSteps((prev) => prev.filter((_, j) => j !== i))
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
                  setSteps((prev) => [
                    ...prev,
                    { text: '', pitfall: '', tool: '' },
                  ])
                }
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t('Add step')}
              </Button>
            </div>

            <div className="space-y-1">
              <div className="text-sm font-medium">
                {t('Failure modes (one per line)')}
              </div>
              <Textarea
                rows={3}
                placeholder={t('What NOT to do, and why')}
                value={failureModes}
                disabled={!canWrite}
                onChange={(e) => setFailureModes(e.target.value)}
              />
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
                  ? t('Update procedure')
                  : t('Save procedure')}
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
                {t('Add a goal and at least one step to see the preview.')}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">
            {t('Existing procedures')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
          ) : existing.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No procedures yet.')}
            </p>
          ) : (
            <div className="space-y-2">
              {existing.map((p) => (
                <div key={p.id} className="rounded-md border px-3 py-2">
                  <div className="mb-1 flex items-center gap-2">
                    {p.category && (
                      <Badge variant="outline" className="text-xs">
                        {p.category}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground capitalize">
                      {p.scope}
                    </span>
                    <div className="flex-1" />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={!canWrite}
                      onClick={() => startEdit(p)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {p.content.slice(0, 240)}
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

export default function MemoryProceduresPage() {
  return (
    <AdminMemoryShell>
      <ProceduresContent />
    </AdminMemoryShell>
  );
}
