import { MemorySettings } from '@activepieces/shared';
import { t } from 'i18next';
import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { memorySettingsHooks } from '../lib/memory-settings-hooks';
import { toastTuningError } from '../lib/tuning-errors';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

/** '' (blank) means "use the engine default" — we send undefined, not 0. */
function toNum(s: string): number | undefined {
  if (s.trim() === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

type NumField = {
  key: string;
  value: string;
  set: (v: string) => void;
  label: string;
  hint: string;
};

/**
 * Per-project engine request defaults. Blank = use the engine default; an
 * explicit per-request value always wins over these. Saving requires the
 * `memory.tuning` entitlement — without it the PUT 403s and the global mutation
 * handler surfaces the upgrade dialog.
 */
export function MemorySettingsCard({ projectId }: { projectId: string }) {
  const { data: settings } = memorySettingsHooks.useSettings(projectId);
  const update = memorySettingsHooks.useUpdate(projectId);

  const [horizonDays, setHorizonDays] = useState('');
  const [limit, setLimit] = useState('');
  const [minConfidence, setMinConfidence] = useState('');
  const [occurrencesPerPattern, setOccurrencesPerPattern] = useState('');
  const [maxTokens, setMaxTokens] = useState('');
  const [memoryLimit, setMemoryLimit] = useState('');
  const [predictionLimit, setPredictionLimit] = useState('');
  const [useHybrid, setUseHybrid] = useState<boolean | undefined>(undefined);
  const [hybridAlpha, setHybridAlpha] = useState('');
  const [threshold, setThreshold] = useState('');
  const [scanLimit, setScanLimit] = useState('');

  useEffect(() => {
    if (!settings) return;
    const str = (n: number | undefined) => n?.toString() ?? '';
    setHorizonDays(str(settings.predict?.horizonDays));
    setLimit(str(settings.predict?.limit));
    setMinConfidence(str(settings.predict?.minConfidence));
    setOccurrencesPerPattern(str(settings.predict?.occurrencesPerPattern));
    setMaxTokens(str(settings.context?.maxTokens));
    setMemoryLimit(str(settings.context?.memoryLimit));
    setPredictionLimit(str(settings.context?.predictionLimit));
    setUseHybrid(settings.retrieval?.useHybrid);
    setHybridAlpha(str(settings.retrieval?.hybridAlpha));
    setThreshold(str(settings.consolidate?.threshold));
    setScanLimit(str(settings.consolidate?.scanLimit));
  }, [settings]);

  const save = () => {
    const body: MemorySettings = {
      predict: {
        horizonDays: toNum(horizonDays),
        limit: toNum(limit),
        minConfidence: toNum(minConfidence),
        occurrencesPerPattern: toNum(occurrencesPerPattern),
      },
      context: {
        maxTokens: toNum(maxTokens),
        memoryLimit: toNum(memoryLimit),
        predictionLimit: toNum(predictionLimit),
      },
      retrieval: {
        useHybrid,
        hybridAlpha: toNum(hybridAlpha),
      },
      consolidate: {
        threshold: toNum(threshold),
        scanLimit: toNum(scanLimit),
      },
    };
    update.mutate(body, {
      onSuccess: () => toast.success(t('Defaults saved')),
      onError: toastTuningError,
    });
  };

  const predictFields: NumField[] = [
    {
      key: 'horizonDays',
      value: horizonDays,
      set: setHorizonDays,
      label: t('Horizon (days)'),
      hint: t('1–365, default 30'),
    },
    {
      key: 'limit',
      value: limit,
      set: setLimit,
      label: t('Max predictions'),
      hint: t('1–200, default 20'),
    },
    {
      key: 'minConfidence',
      value: minConfidence,
      set: setMinConfidence,
      label: t('Min confidence'),
      hint: t('0–1, default 0.5'),
    },
    {
      key: 'occurrencesPerPattern',
      value: occurrencesPerPattern,
      set: setOccurrencesPerPattern,
      label: t('Occurrences / pattern'),
      hint: t('How far each pattern projects'),
    },
  ];

  const contextFields: NumField[] = [
    {
      key: 'maxTokens',
      value: maxTokens,
      set: setMaxTokens,
      label: t('Max tokens'),
      hint: t('Bundle token budget, default 2000'),
    },
    {
      key: 'memoryLimit',
      value: memoryLimit,
      set: setMemoryLimit,
      label: t('Memory limit'),
      hint: t('Memories per bundle'),
    },
    {
      key: 'predictionLimit',
      value: predictionLimit,
      set: setPredictionLimit,
      label: t('Prediction limit'),
      hint: t('Predictions per bundle'),
    },
  ];

  const dedupFields: NumField[] = [
    {
      key: 'threshold',
      value: threshold,
      set: setThreshold,
      label: t('Dedup threshold'),
      hint: t('Cosine "same memory", default 0.92'),
    },
    {
      key: 'scanLimit',
      value: scanLimit,
      set: setScanLimit,
      label: t('Scan limit'),
      hint: t('Memories scanned per pass, default 1000'),
    },
  ];

  const renderField = (f: NumField) => (
    <div key={f.key} className="flex flex-col gap-1">
      <label className="text-xs font-medium">{f.label}</label>
      <Input
        type="number"
        placeholder={t('default')}
        value={f.value}
        onChange={(e) => f.set(e.target.value)}
      />
      <span className="text-[11px] text-muted-foreground">{f.hint}</span>
    </div>
  );

  const section = (title: string, fields: NumField[]) => (
    <div>
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {fields.map(renderField)}
      </div>
    </div>
  );

  return (
    <div className="rounded-lg border bg-card p-6">
      <div className="mb-1 text-base font-semibold">{t('Engine defaults')}</div>
      <p className="mb-5 max-w-prose text-sm text-muted-foreground">
        {t(
          'What this project asks the engine for when a caller does not say. Leave blank to use the engine default; a per-request value always wins.',
        )}
      </p>

      <div className="flex flex-col gap-5">
        {section(t('Prediction'), predictFields)}
        {section(t('Context bundle'), contextFields)}

        <div>
          <div className="mb-2 text-sm font-medium">{t('Retrieval')}</div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">
                {t('Hybrid search')}
              </label>
              <div className="flex h-9 items-center">
                <Switch
                  checked={useHybrid ?? true}
                  onCheckedChange={setUseHybrid}
                />
              </div>
              <span className="text-[11px] text-muted-foreground">
                {t('Vector + keyword blend. On by default.')}
              </span>
            </div>
            {renderField({
              key: 'hybridAlpha',
              value: hybridAlpha,
              set: setHybridAlpha,
              label: t('Hybrid alpha'),
              hint: t('0 = keyword only, 1 = vector only'),
            })}
          </div>
        </div>

        {section(t('Dedup'), dedupFields)}

        <div className="flex justify-end border-t pt-4">
          <Button size="sm" loading={update.isPending} onClick={save}>
            <Save className="mr-1.5 h-3.5 w-3.5" />
            {t('Save defaults')}
          </Button>
        </div>
      </div>
    </div>
  );
}
