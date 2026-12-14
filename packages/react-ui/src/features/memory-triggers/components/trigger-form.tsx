import { MemoryWebhookEventType } from '@activepieces/shared';
import { t } from 'i18next';
import { Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';

import type {
  AlertRule,
  CreateAlertRuleRequest,
  NotificationChannel,
  Trigger,
  TriggerKind,
} from '../lib/triggers-api';

const ENGINE_EVENT_TYPES: { value: string; label: string; hint: string }[] = [
  {
    value: MemoryWebhookEventType.PATTERN_EMERGED,
    label: 'pattern.emerged',
    hint: 'A new behavior_pattern memory landed for a subject.',
  },
  {
    value: MemoryWebhookEventType.PATTERN_VIOLATED,
    label: 'pattern.violated',
    hint: 'Subject activity contradicts an existing pattern.',
  },
  {
    value: MemoryWebhookEventType.SEGMENT_CHANGED,
    label: 'segment.changed',
    hint: 'Subject\'s RFM segment label changed (e.g. champions → at_risk).',
  },
  {
    value: MemoryWebhookEventType.RISK_FIRED,
    label: 'risk.fired',
    hint: 'A risk indicator crossed a severity threshold.',
  },
  {
    value: MemoryWebhookEventType.CONSENT_CHANGED,
    label: 'consent.changed',
    hint: 'A CONSENT memory was written (opt-in/out, scope change).',
  },
];

const TRIGGER_KINDS: { value: TriggerKind; label: string; hint: string }[] = [
  {
    value: 'engine-event',
    label: 'Engine event',
    hint: 'Fires when a memory event of the chosen types is emitted (e.g. pattern.emerged, risk.fired).',
  },
  {
    value: 'memory-value',
    label: 'Typed value crosses threshold',
    hint: 'Fires when a registered numeric attribute (e.g. credit_score, HbA1c) satisfies the chosen operator/range for a subject. Backed by the typed-attribute layer.',
  },
  {
    value: 'segment-change',
    label: 'RFM segment changes',
    hint: 'Fires when a subject moves between RFM segments (e.g. loyal → at_risk).',
  },
  {
    value: 'pattern-emerged',
    label: 'New pattern emerges',
    hint: 'Fires when the miner produces a new pattern of the chosen kind for any subject.',
  },
];

/**
 * Form for creating or editing a single alert rule. Stays controlled
 * locally; parent owns persistence. Triggers are kept simple — the
 * Rust evaluator supports more complex shapes (filter, throttle) but
 * v1 UI exposes only the fields most customers actually configure.
 */
export function TriggerForm({
  initial,
  onSubmit,
  submitting,
  submitLabel,
}: {
  initial?: AlertRule;
  onSubmit: (body: CreateAlertRuleRequest) => void;
  submitting?: boolean;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [trigger, setTrigger] = useState<Trigger>(
    initial?.trigger ?? { kind: 'engine-event', eventTypes: [] },
  );
  const [notify, setNotify] = useState<NotificationChannel[]>(
    initial?.notify ?? [{ kind: 'webhook', url: '' }],
  );
  const [cooldownSecs, setCooldownSecs] = useState<number | ''>(
    initial?.throttle?.cooldownSecs ?? '',
  );

  const valid =
    name.trim().length > 0 &&
    notify.length > 0 &&
    notify.every(
      (n) => (n.kind === 'webhook' ? n.url.trim().length > 0 : true),
    );

  const submit = () => {
    if (!valid || submitting) return;
    onSubmit({
      name: name.trim(),
      description: description.trim() || undefined,
      enabled,
      trigger,
      notify,
      throttle:
        typeof cooldownSecs === 'number' ? { cooldownSecs } : undefined,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Name')}</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('e.g. HbA1c spike') as string}
          />
        </div>
        <div className="flex items-center gap-2 mt-5 md:mt-0">
          <Switch checked={enabled} onCheckedChange={setEnabled} />
          <Label className="text-xs cursor-pointer" onClick={() => setEnabled(!enabled)}>
            {enabled ? t('Enabled') : t('Disabled')}
          </Label>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">{t('Description')}</Label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('Why does this trigger exist? Helps future you.') as string}
          rows={2}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs">{t('Trigger')}</Label>
        <Select
          value={trigger.kind}
          onValueChange={(v) => setTrigger({ kind: v as TriggerKind })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRIGGER_KINDS.map((k) => (
              <SelectItem key={k.value} value={k.value}>
                {k.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="text-xs text-muted-foreground">
          {TRIGGER_KINDS.find((k) => k.value === trigger.kind)?.hint}
        </div>
        <TriggerFields trigger={trigger} onChange={setTrigger} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs">{t('Notification channels')}</Label>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setNotify([...notify, { kind: 'webhook', url: '' }])
            }
          >
            <Plus className="size-3" />
            {t('Add channel')}
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          {notify.map((channel, idx) => (
            <ChannelEditor
              key={idx}
              channel={channel}
              onChange={(next) =>
                setNotify(notify.map((c, i) => (i === idx ? next : c)))
              }
              onRemove={() =>
                setNotify(notify.filter((_, i) => i !== idx))
              }
              removable={notify.length > 1}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">{t('Throttle (cooldown seconds)')}</Label>
        <Input
          type="number"
          min={0}
          value={cooldownSecs}
          onChange={(e) =>
            setCooldownSecs(e.target.value === '' ? '' : Number(e.target.value))
          }
          placeholder={t('Leave blank for no throttle') as string}
          className="w-48"
        />
        <div className="text-xs text-muted-foreground">
          {t('Suppresses duplicate fires for the same dedupe key within this window.')}
        </div>
      </div>

      <div className="flex justify-end mt-2">
        <Button onClick={submit} disabled={!valid || submitting}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

function TriggerFields({
  trigger,
  onChange,
}: {
  trigger: Trigger;
  onChange: (t: Trigger) => void;
}) {
  if (trigger.kind === 'engine-event') {
    const selected = trigger.eventTypes ?? [];
    return (
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">{t('Event types')}</Label>
        <MultiSelectPieceProperty
          placeholder={t('Select one or more event types') as string}
          options={ENGINE_EVENT_TYPES.map((e) => ({
            value: e.value,
            label: e.label,
          }))}
          initialValues={selected}
          onChange={(values) =>
            onChange({
              ...trigger,
              eventTypes: (values ?? []).map((v) => String(v)),
            })
          }
          showDeselect={selected.length > 0}
        />
        <div className="text-xs text-muted-foreground space-y-0.5">
          {ENGINE_EVENT_TYPES.map((e) => (
            <div key={e.value}>
              <code className="font-mono">{e.label}</code> — {e.hint}
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (trigger.kind === 'memory-value') {
    const op = trigger.op ?? 'in_range';
    const needsMin = op !== 'lte' && op !== 'lt';
    const needsMax = op !== 'gte' && op !== 'gt';
    return (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Attribute key')}</Label>
            <Input
              value={trigger.attributeKey ?? ''}
              onChange={(e) =>
                onChange({ ...trigger, attributeKey: e.target.value })
              }
              placeholder="credit_score"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Operator')}</Label>
            <Select
              value={op}
              onValueChange={(v) =>
                onChange({ ...trigger, op: v as Trigger['op'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="in_range">in range [min, max]</SelectItem>
                <SelectItem value="out_of_range">outside [min, max]</SelectItem>
                <SelectItem value="gte">≥ min</SelectItem>
                <SelectItem value="gt">&gt; min</SelectItem>
                <SelectItem value="lte">≤ max</SelectItem>
                <SelectItem value="lt">&lt; max</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {needsMin && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Min')}</Label>
              <Input
                type="number"
                value={trigger.min ?? ''}
                onChange={(e) =>
                  onChange({
                    ...trigger,
                    min: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="600"
              />
            </div>
          )}
          {needsMax && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Max')}</Label>
              <Input
                type="number"
                value={trigger.max ?? ''}
                onChange={(e) =>
                  onChange({
                    ...trigger,
                    max: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="700"
              />
            </div>
          )}
        </div>
      </div>
    );
  }
  if (trigger.kind === 'pattern-emerged') {
    return (
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">{t('Pattern kind')}</Label>
        <Input
          value={trigger.patternKind ?? ''}
          onChange={(e) =>
            onChange({ ...trigger, patternKind: e.target.value })
          }
          placeholder="recurring_event"
        />
      </div>
    );
  }
  return null;
}

function ChannelEditor({
  channel,
  onChange,
  onRemove,
  removable,
}: {
  channel: NotificationChannel;
  onChange: (next: NotificationChannel) => void;
  onRemove: () => void;
  removable: boolean;
}) {
  return (
    <div className="border rounded-md p-3 flex flex-col gap-2 bg-card">
      <div className="flex items-center justify-between gap-2">
        <Select
          value={channel.kind}
          onValueChange={(v) => {
            if (v === 'webhook') onChange({ kind: 'webhook', url: '' });
            else onChange({ kind: 'memory' });
          }}
        >
          <SelectTrigger className="w-40 h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="webhook">Webhook</SelectItem>
            <SelectItem value="memory">Memory channel</SelectItem>
          </SelectContent>
        </Select>
        {removable && (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
      {channel.kind === 'webhook' ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Webhook URL')}</Label>
            <Input
              value={channel.url}
              onChange={(e) =>
                onChange({ ...channel, url: e.target.value })
              }
              placeholder="https://your-system.example.com/memory-events"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('HMAC secret (optional)')}</Label>
            <Input
              type="password"
              value={channel.secret ?? ''}
              onChange={(e) =>
                onChange({ ...channel, secret: e.target.value || undefined })
              }
              placeholder={t('Leave blank to skip signing') as string}
            />
            <div className="text-xs text-muted-foreground">
              {t(
                'When set, every delivery carries an X-Memory-Signature header with HMAC-SHA256 of the body.',
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Memory category')}</Label>
          <Input
            value={channel.category ?? ''}
            onChange={(e) =>
              onChange({ ...channel, category: e.target.value || undefined })
            }
            placeholder="alerts"
          />
          <div className="text-xs text-muted-foreground">
            {t(
              'The engine writes the alert as an OBSERVATION memory in this category — self-documenting audit trail.',
            )}
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 mt-1">
        <Badge variant="outline" className="text-xs">
          {channel.kind === 'webhook' ? 'HTTPS POST' : 'OBSERVATION write'}
        </Badge>
      </div>
    </div>
  );
}
