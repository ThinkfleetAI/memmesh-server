import { Permission } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  DEFAULT_WEIGHTS,
  memoryTuningApi,
  normalizeWeights,
  RetrievalWeightsInput,
  WEIGHT_KEYS,
  WEIGHT_LABELS,
} from '@/features/admin-memory/lib/memory-tuning-api';
import { MemorySettingsCard } from '@/features/memory-settings/components/memory-settings-card';
import { toastTuningError } from '@/features/memory-settings/lib/tuning-errors';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryTuningPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  const projectId = project.id;
  const queryClient = useQueryClient();
  const queryKey = ['retrieval-weights', projectId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => memoryTuningApi.get(projectId),
  });

  const [draft, setDraft] = useState<RetrievalWeightsInput>(DEFAULT_WEIGHTS);
  const [saved, setSaved] = useState(false);

  // Seed the sliders from the server once loaded.
  useEffect(() => {
    if (data) {
      setDraft({
        keyword: data.keyword,
        semantic: data.semantic,
        recency: data.recency,
        confidence: data.confidence,
        importance: data.importance,
      });
    }
  }, [data]);

  const save = useMutation({
    mutationFn: () => memoryTuningApi.save(projectId, draft),
    onSuccess: (res) => {
      queryClient.setQueryData(queryKey, res);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    },
    // Writes are gated on memory.tuning; without this a 403 fails silently.
    onError: toastTuningError,
  });

  const preview = normalizeWeights(draft);
  const sampleCount = data?.sampleCount ?? 0;

  return (
    <AdminMemoryShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Tuning</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Fine-tune how this project ranks retrieved memory. Weight the
            signals toward what matters for your data — exact keywords, meaning,
            recency, trust, or importance. Saved weights are normalized and
            apply to the next search.
          </p>
          {sampleCount > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Auto-refined by {sampleCount.toLocaleString()} outcome
              {sampleCount === 1 ? '' : 's'} so far.
            </p>
          )}
        </header>

        <div className="rounded-lg border bg-card p-6">
          <div className="mb-1 text-base font-semibold">Retrieval weights</div>
          <p className="mb-5 max-w-prose text-sm text-muted-foreground">
            How this project ranks the memory it retrieves.
          </p>
          <div className="flex flex-col gap-6">
            {WEIGHT_KEYS.map((key) => {
              const meta = WEIGHT_LABELS[key];
              const pct = Math.round(preview[key] * 100);
              return (
                <div key={key} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-sm font-medium">{meta.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {meta.help}
                      </span>
                    </div>
                    <span className="font-mono text-sm tabular-nums text-muted-foreground">
                      {pct}%
                    </span>
                  </div>
                  <Slider
                    value={[draft[key]]}
                    min={0}
                    max={1}
                    step={0.01}
                    onValueChange={(v) =>
                      setDraft((d) => ({ ...d, [key]: v[0] }))
                    }
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex items-center justify-between border-t pt-4">
            <p className="text-xs text-muted-foreground">
              The percentages show the{' '}
              <span className="font-medium">effective</span> blend after
              normalizing to 100%.
            </p>
            <div className="flex items-center gap-2">
              {saved && (
                <span className="text-xs font-medium text-green-600">
                  Saved
                </span>
              )}
              {!canManagePolicy && (
                <span className="text-xs text-muted-foreground">
                  Read-only — retrieval policy requires the Memory Steward role.
                </span>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDraft({ ...DEFAULT_WEIGHTS })}
                disabled={isLoading || save.isPending || !canManagePolicy}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset to defaults
              </Button>
              <Button
                size="sm"
                onClick={() => save.mutate()}
                disabled={isLoading || save.isPending || !canManagePolicy}
              >
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {save.isPending ? 'Saving…' : 'Save weights'}
              </Button>
            </div>
          </div>
        </div>

        <MemorySettingsCard projectId={projectId} />
      </div>
    </AdminMemoryShell>
  );
}
