import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Bell, BellRing, History, Plus, Trash2, Webhook } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatUtils } from '@/lib/utils';

import {
  memoryAlertsApi,
  type AlertFire,
  type AlertRule,
  type AlertTriggerKind,
  type CreateAlertRuleRequest,
} from '../lib/memory-alerts-api';

const TRIGGER_KINDS: { value: AlertTriggerKind; label: string }[] = [
  { value: 'engine-event', label: 'Engine event' },
  { value: 'segment-change', label: 'Segment change' },
  { value: 'pattern-emerged', label: 'Pattern emerged' },
];

type NotifyKind = 'webhook' | 'memory-write';

type DraftState = {
  name: string;
  description: string;
  enabled: boolean;
  triggerKind: AlertTriggerKind;
  eventTypes: string;
  patternKind: string;
  filterSubjectKind: string;
  filterExternalIdPattern: string;
  notifyKind: NotifyKind;
  webhookUrl: string;
  webhookSecret: string;
  writeAsContent: string;
  maxPerHour: string;
  cooldownMinutes: string;
};

const EMPTY_DRAFT: DraftState = {
  name: '',
  description: '',
  enabled: true,
  triggerKind: 'engine-event',
  eventTypes: '',
  patternKind: '',
  filterSubjectKind: '',
  filterExternalIdPattern: '',
  notifyKind: 'webhook',
  webhookUrl: '',
  webhookSecret: '',
  writeAsContent: '',
  maxPerHour: '',
  cooldownMinutes: '',
};

function ruleToDraft(rule: AlertRule): DraftState {
  const notify = rule.notify[0];
  const notifyKind: NotifyKind = notify?.writeAs ? 'memory-write' : 'webhook';
  return {
    name: rule.name,
    description: rule.description ?? '',
    enabled: rule.enabled,
    triggerKind: (rule.trigger.kind as AlertTriggerKind) ?? 'engine-event',
    eventTypes: (rule.trigger.eventTypes ?? []).join(', '),
    patternKind: rule.trigger.patternKind ?? '',
    filterSubjectKind: rule.filter?.subjectKind ?? '',
    filterExternalIdPattern: rule.filter?.subjectExternalIdPattern ?? '',
    notifyKind,
    webhookUrl: notify?.url ?? '',
    webhookSecret: notify?.secret ?? '',
    writeAsContent: notify?.writeAs?.content ?? '',
    maxPerHour: rule.throttle?.maxPerHour ? String(rule.throttle.maxPerHour) : '',
    cooldownMinutes: rule.throttle?.cooldownMinutes
      ? String(rule.throttle.cooldownMinutes)
      : '',
  };
}

function draftToRequest(d: DraftState): CreateAlertRuleRequest {
  const eventTypes = d.eventTypes
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const throttle: CreateAlertRuleRequest['throttle'] = {};
  if (d.maxPerHour) throttle.maxPerHour = Number(d.maxPerHour);
  if (d.cooldownMinutes) throttle.cooldownMinutes = Number(d.cooldownMinutes);
  return {
    name: d.name.trim(),
    description: d.description.trim() || undefined,
    enabled: d.enabled,
    trigger: {
      kind: d.triggerKind,
      ...(eventTypes.length ? { eventTypes } : {}),
      ...(d.patternKind.trim() ? { patternKind: d.patternKind.trim() } : {}),
    },
    filter:
      d.filterSubjectKind.trim() || d.filterExternalIdPattern.trim()
        ? {
            ...(d.filterSubjectKind.trim()
              ? { subjectKind: d.filterSubjectKind.trim() }
              : {}),
            ...(d.filterExternalIdPattern.trim()
              ? { subjectExternalIdPattern: d.filterExternalIdPattern.trim() }
              : {}),
          }
        : undefined,
    notify: [
      d.notifyKind === 'webhook'
        ? {
            kind: 'webhook',
            url: d.webhookUrl.trim(),
            ...(d.webhookSecret.trim() ? { secret: d.webhookSecret.trim() } : {}),
          }
        : {
            kind: 'memory-write',
            writeAs: { content: d.writeAsContent.trim(), scope: 'project' },
          },
    ],
    throttle: Object.keys(throttle).length ? throttle : undefined,
  };
}

export function MemoryAlertsPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [firesFor, setFiresFor] = useState<AlertRule | null>(null);

  const rules = useQuery({
    queryKey: ['memory-alerts', projectId],
    queryFn: () => memoryAlertsApi.list(projectId),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['memory-alerts', projectId] });

  const saveMutation = useMutation({
    mutationFn: (d: DraftState) =>
      editingId
        ? memoryAlertsApi.update(projectId, editingId, draftToRequest(d))
        : memoryAlertsApi.create(projectId, draftToRequest(d)),
    onSuccess: () => {
      invalidate();
      setDialogOpen(false);
      toast.success(editingId ? t('Alert rule updated') : t('Alert rule created'));
    },
    onError: (err) =>
      toast.error(t('Failed to save alert rule'), {
        description: String(err instanceof Error ? err.message : err),
      }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      memoryAlertsApi.update(projectId, id, { enabled }),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => memoryAlertsApi.remove(projectId, id),
    onSuccess: () => {
      invalidate();
      toast.success(t('Alert rule deleted'));
    },
  });

  const openCreate = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setDialogOpen(true);
  };

  const openEdit = (rule: AlertRule) => {
    setEditingId(rule.id);
    setDraft(ruleToDraft(rule));
    setDialogOpen(true);
  };

  const onDelete = (rule: AlertRule) => {
    if (!confirm(t('Delete "{name}"? This also removes its fire history.', { name: rule.name })))
      return;
    deleteMutation.mutate(rule.id);
  };

  const canSave =
    draft.name.trim().length > 0 &&
    (draft.notifyKind === 'webhook'
      ? draft.webhookUrl.trim().length > 0
      : draft.writeAsContent.trim().length > 0);

  const list = rules.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <BellRing className="size-4" />
                {t('Alert rules')}
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                {t(
                  'Fire a webhook or write a memory when the engine emits an event, a subject changes segment, or a new behavior pattern emerges.',
                )}
              </p>
            </div>
            <Button onClick={openCreate}>
              <Plus className="size-4 mr-1" /> {t('New alert rule')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {rules.isLoading ? (
            <div className="grid gap-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : rules.isError ? (
            <p className="text-sm text-rose-600">
              {String((rules.error as Error)?.message ?? rules.error)}
            </p>
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('No alert rules yet. Click "New alert rule" to create your first one.')}
            </p>
          ) : (
            <div className="space-y-2">
              {list.map((rule) => (
                <AlertRuleRow
                  key={rule.id}
                  rule={rule}
                  onToggle={(enabled) => toggleMutation.mutate({ id: rule.id, enabled })}
                  onEdit={() => openEdit(rule)}
                  onDelete={() => onDelete(rule)}
                  onViewFires={() => setFiresFor(rule)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertRuleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editingId !== null}
        draft={draft}
        setDraft={setDraft}
        canSave={canSave}
        saving={saveMutation.isPending}
        onSave={() => saveMutation.mutate(draft)}
      />

      <FiresDialog
        projectId={projectId}
        rule={firesFor}
        onClose={() => setFiresFor(null)}
      />
    </div>
  );
}

function AlertRuleRow({
  rule,
  onToggle,
  onEdit,
  onDelete,
  onViewFires,
}: {
  rule: AlertRule;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onViewFires: () => void;
}) {
  const notifyKinds = rule.notify.map((n) => (n.writeAs ? 'memory-write' : n.kind));
  return (
    <div className="rounded-md border p-3 flex items-start gap-3">
      <Bell className="size-4 mt-1 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button className="font-medium hover:underline text-left" onClick={onEdit}>
            {rule.name}
          </button>
          <Badge variant="outline" className="text-xs font-mono">
            {rule.trigger.kind}
          </Badge>
          {(rule.trigger.eventTypes ?? []).map((e) => (
            <Badge key={e} variant="accent" className="text-[10px] font-mono">
              {e}
            </Badge>
          ))}
        </div>
        {rule.description && (
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
            {rule.description}
          </p>
        )}
        <div className="text-xs text-muted-foreground mt-1 flex items-center flex-wrap gap-1.5">
          {notifyKinds.map((k, i) => (
            <Badge key={`${k}-${i}`} variant="outline" className="text-[10px] gap-1">
              <Webhook className="size-3" />
              {k}
            </Badge>
          ))}
          {rule.throttle?.maxPerHour != null && (
            <span>· {t('max {n}/hr', { n: rule.throttle.maxPerHour })}</span>
          )}
          {rule.throttle?.cooldownMinutes != null && (
            <span>· {t('{n}m cooldown', { n: rule.throttle.cooldownMinutes })}</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button size="icon" variant="ghost" onClick={onViewFires} title={t('Fire history')}>
          <History className="size-4" />
        </Button>
        <Button size="icon" variant="ghost" onClick={onDelete} title={t('Delete')}>
          <Trash2 className="size-4" />
        </Button>
        <Switch checked={rule.enabled} onCheckedChange={onToggle} />
      </div>
    </div>
  );
}

function AlertRuleDialog({
  open,
  onOpenChange,
  editing,
  draft,
  setDraft,
  canSave,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: boolean;
  draft: DraftState;
  setDraft: (d: DraftState) => void;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const set = <K extends keyof DraftState>(key: K, value: DraftState[K]) =>
    setDraft({ ...draft, [key]: value });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? t('Edit alert rule') : t('New alert rule')}</DialogTitle>
          <DialogDescription>
            {t('Pick a trigger, an optional subject filter, a notification, and throttling.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="alert-name">{t('Name')}</Label>
            <Input
              id="alert-name"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder={t('Churn-risk webhook')}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="alert-desc">{t('Description')}</Label>
            <Textarea
              id="alert-desc"
              value={draft.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder={t('Optional — what this rule is for.')}
              rows={2}
            />
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="alert-enabled"
              checked={draft.enabled}
              onCheckedChange={(v) => set('enabled', v)}
            />
            <Label htmlFor="alert-enabled">{t('Enabled')}</Label>
          </div>

          <fieldset className="rounded-md border p-3 space-y-3">
            <legend className="text-xs font-medium px-1 text-muted-foreground">
              {t('Trigger')}
            </legend>
            <div className="grid gap-2">
              <Label>{t('Trigger kind')}</Label>
              <Select
                value={draft.triggerKind}
                onValueChange={(v) => set('triggerKind', v as AlertTriggerKind)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRIGGER_KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {t(k.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {draft.triggerKind === 'engine-event' && (
              <div className="grid gap-2">
                <Label htmlFor="alert-events">{t('Event types (comma-separated)')}</Label>
                <Input
                  id="alert-events"
                  value={draft.eventTypes}
                  onChange={(e) => set('eventTypes', e.target.value)}
                  placeholder="order.placed, subscription.cancelled"
                />
              </div>
            )}
            {draft.triggerKind === 'pattern-emerged' && (
              <div className="grid gap-2">
                <Label htmlFor="alert-pattern">{t('Pattern kind (optional)')}</Label>
                <Input
                  id="alert-pattern"
                  value={draft.patternKind}
                  onChange={(e) => set('patternKind', e.target.value)}
                  placeholder="cadence, rfm_churn_risk"
                />
              </div>
            )}
          </fieldset>

          <fieldset className="rounded-md border p-3 space-y-3">
            <legend className="text-xs font-medium px-1 text-muted-foreground">
              {t('Subject filter (optional)')}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="alert-subject-kind">{t('Subject kind')}</Label>
                <Input
                  id="alert-subject-kind"
                  value={draft.filterSubjectKind}
                  onChange={(e) => set('filterSubjectKind', e.target.value)}
                  placeholder="contact"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="alert-subject-pattern">{t('External id pattern')}</Label>
                <Input
                  id="alert-subject-pattern"
                  value={draft.filterExternalIdPattern}
                  onChange={(e) => set('filterExternalIdPattern', e.target.value)}
                  placeholder="vip-*"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="rounded-md border p-3 space-y-3">
            <legend className="text-xs font-medium px-1 text-muted-foreground">
              {t('Notify')}
            </legend>
            <div className="grid gap-2">
              <Label>{t('Notification')}</Label>
              <Select
                value={draft.notifyKind}
                onValueChange={(v) => set('notifyKind', v as NotifyKind)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="webhook">{t('Webhook')}</SelectItem>
                  <SelectItem value="memory-write">{t('Write a memory')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.notifyKind === 'webhook' ? (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="alert-url">{t('Webhook URL')}</Label>
                  <Input
                    id="alert-url"
                    value={draft.webhookUrl}
                    onChange={(e) => set('webhookUrl', e.target.value)}
                    placeholder="https://hooks.example.com/memory"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="alert-secret">{t('Signing secret (optional)')}</Label>
                  <Input
                    id="alert-secret"
                    value={draft.webhookSecret}
                    onChange={(e) => set('webhookSecret', e.target.value)}
                    placeholder="whsec_…"
                  />
                </div>
              </>
            ) : (
              <div className="grid gap-2">
                <Label htmlFor="alert-writeas">{t('Memory content')}</Label>
                <Textarea
                  id="alert-writeas"
                  value={draft.writeAsContent}
                  onChange={(e) => set('writeAsContent', e.target.value)}
                  placeholder={t('e.g. "Subject entered churn-risk segment"')}
                  rows={2}
                />
              </div>
            )}
          </fieldset>

          <fieldset className="rounded-md border p-3 space-y-3">
            <legend className="text-xs font-medium px-1 text-muted-foreground">
              {t('Throttle (optional)')}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="alert-maxhr">{t('Max per hour')}</Label>
                <Input
                  id="alert-maxhr"
                  type="number"
                  min={1}
                  max={1000}
                  value={draft.maxPerHour}
                  onChange={(e) => set('maxPerHour', e.target.value)}
                  placeholder={t('unlimited')}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="alert-cooldown">{t('Cooldown (minutes)')}</Label>
                <Input
                  id="alert-cooldown"
                  type="number"
                  min={1}
                  value={draft.cooldownMinutes}
                  onChange={(e) => set('cooldownMinutes', e.target.value)}
                  placeholder={t('none')}
                />
              </div>
            </div>
          </fieldset>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={onSave} disabled={!canSave || saving}>
            {saving ? t('Saving…') : editing ? t('Save changes') : t('Create rule')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FiresDialog({
  projectId,
  rule,
  onClose,
}: {
  projectId: string;
  rule: AlertRule | null;
  onClose: () => void;
}) {
  const fires = useQuery({
    queryKey: ['memory-alert-fires', projectId, rule?.id],
    queryFn: () => memoryAlertsApi.fires(projectId, rule!.id),
    enabled: !!rule,
  });

  return (
    <Dialog open={!!rule} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[560px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="size-4" />
            {t('Fire history')}
            {rule && <span className="text-sm text-muted-foreground">— {rule.name}</span>}
          </DialogTitle>
          <DialogDescription>{t('Most recent 100 fires for this rule.')}</DialogDescription>
        </DialogHeader>
        {fires.isLoading ? (
          <div className="grid gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (fires.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('No fires recorded yet.')}</p>
        ) : (
          <ul className="divide-y text-sm">
            {(fires.data ?? []).map((f: AlertFire) => (
              <li key={f.id} className="py-2 flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-muted-foreground truncate">
                  {f.dedupeKey}
                </span>
                <span className="text-xs shrink-0">
                  {formatUtils.formatDate(new Date(f.firedAt))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
