import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Bell, Plus, Trash2, ZapOff, Zap } from 'lucide-react';
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { TriggerForm } from '@/features/memory-triggers/components/trigger-form';
import {
  triggersApi,
  type AlertRule,
  type CreateAlertRuleRequest,
} from '@/features/memory-triggers/lib/triggers-api';

/**
 * Triggers — webhook + memory-channel alert rules. Frontend for the
 * existing Phase 3j memory_alert_rule backend.
 *
 * Customers use this to wire memory events into external systems:
 *   - "Notify our PagerDuty when a HIPAA-tagged subject's HbA1c
 *     crosses 7.0"
 *   - "POST to /sales/at-risk-leads whenever an RFM segment-change
 *     event fires"
 *
 * Webhook channels carry HMAC-SHA256 signing if a secret is set;
 * memory channels write the alert as an OBSERVATION memory so the
 * audit log shows the alert beside the data that fired it.
 */
export default function TriggersPage() {
  const { projectId } = useParams<{ projectId: string }>();
  if (!projectId) return null;

  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AlertRule | null>(null);

  const rules = useQuery({
    queryKey: ['triggers', projectId],
    queryFn: () => triggersApi.list(projectId),
  });

  const create = useMutation({
    mutationFn: (body: CreateAlertRuleRequest) =>
      triggersApi.create(projectId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['triggers', projectId] });
      setCreating(false);
    },
  });

  const update = useMutation({
    mutationFn: (vars: { alertId: string; body: CreateAlertRuleRequest }) =>
      triggersApi.update(projectId, vars.alertId, vars.body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['triggers', projectId] });
      setEditing(null);
    },
  });

  const remove = useMutation({
    mutationFn: (alertId: string) => triggersApi.remove(projectId, alertId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['triggers', projectId] });
    },
  });

  const toggle = useMutation({
    mutationFn: (vars: { alertId: string; enabled: boolean }) =>
      triggersApi.update(projectId, vars.alertId, { enabled: vars.enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['triggers', projectId] });
    },
  });

  return (
    <div className="container mx-auto py-6 px-4 max-w-5xl">
      <DashboardPageHeader
        title={t('Triggers')}
        description={t(
          'Wire memory events to webhooks or self-documenting memory channels. Trigger fires send signed HTTPS POSTs or write OBSERVATION memories with full audit provenance.',
        )}
      >
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          {t('New trigger')}
        </Button>
      </DashboardPageHeader>

      <div className="mt-6 flex flex-col gap-3">
        {rules.isLoading ? (
          <>
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </>
        ) : !rules.data || rules.data.length === 0 ? (
          <Card>
            <CardContent className="pt-8 pb-8 text-center text-sm text-muted-foreground">
              <Bell className="size-8 mx-auto mb-2 opacity-50" />
              <div className="mb-3">
                {t('No triggers yet.')}
              </div>
              <Button onClick={() => setCreating(true)} variant="outline">
                <Plus className="size-4" />
                {t('Create your first trigger')}
              </Button>
            </CardContent>
          </Card>
        ) : (
          rules.data.map((rule) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              onEdit={() => setEditing(rule)}
              onRemove={() => {
                if (
                  window.confirm(
                    t('Delete trigger "{name}"? This cannot be undone.', {
                      name: rule.name,
                    }) as string,
                  )
                ) {
                  remove.mutate(rule.id);
                }
              }}
              onToggle={(enabled) =>
                toggle.mutate({ alertId: rule.id, enabled })
              }
              pending={
                (toggle.isPending && toggle.variables?.alertId === rule.id) ||
                (remove.isPending && remove.variables === rule.id)
              }
            />
          ))
        )}
      </div>

      <Dialog open={creating} onOpenChange={(open) => !open && setCreating(false)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('New trigger')}</DialogTitle>
          </DialogHeader>
          <TriggerForm
            onSubmit={(body) => create.mutate(body)}
            submitting={create.isPending}
            submitLabel={t('Create trigger')}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('Edit trigger')}</DialogTitle>
          </DialogHeader>
          {editing && (
            <TriggerForm
              initial={editing}
              onSubmit={(body) =>
                update.mutate({ alertId: editing.id, body })
              }
              submitting={update.isPending}
              submitLabel={t('Save changes')}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RuleRow({
  rule,
  onEdit,
  onRemove,
  onToggle,
  pending,
}: {
  rule: AlertRule;
  onEdit: () => void;
  onRemove: () => void;
  onToggle: (enabled: boolean) => void;
  pending: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base flex items-center gap-2 flex-wrap">
              {rule.enabled ? (
                <Zap className="size-4 text-green-600" />
              ) : (
                <ZapOff className="size-4 text-muted-foreground" />
              )}
              {rule.name}
              <Badge variant="outline" className="text-xs font-mono">
                {rule.trigger.kind}
              </Badge>
            </CardTitle>
            {rule.description && (
              <div className="text-sm text-muted-foreground mt-1">
                {rule.description}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={rule.enabled}
              onCheckedChange={onToggle}
              disabled={pending}
            />
            <Button variant="ghost" size="sm" onClick={onEdit}>
              {t('Edit')}
            </Button>
            <Button variant="ghost" size="sm" onClick={onRemove} disabled={pending}>
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="flex flex-wrap gap-2 text-xs">
          {rule.notify.map((channel, i) => (
            <Badge key={i} variant="outline" className="font-mono">
              {channel.kind === 'webhook'
                ? `→ ${truncateUrl(channel.url)}`
                : `→ memory:${channel.category ?? 'alerts'}`}
            </Badge>
          ))}
          {rule.throttle?.cooldownSecs ? (
            <Badge variant="outline" className="text-xs">
              {t('throttle: {n}s', { n: rule.throttle.cooldownSecs })}
            </Badge>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function truncateUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname.length > 1 ? u.pathname : ''}`;
  } catch {
    return url.length > 40 ? url.slice(0, 40) + '…' : url;
  }
}
