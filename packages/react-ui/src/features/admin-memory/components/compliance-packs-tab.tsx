import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ShieldCheck, ShieldOff, AlertTriangle } from 'lucide-react';
import React from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';

import {
  compliancePacksApi,
  type CompliancePackManifest,
  type ProjectPackEnablement,
} from '../lib/compliance-packs-api';

/**
 * Phase 3g v6 — per-project compliance pack toggle UI.
 *
 * Lists every pack installed in the engine alongside whether it's
 * enabled for the current project. Toggling flips the row in
 * project_compliance_pack; the Rust engine picks it up on the next
 * cache refresh (~30s).
 */
export function CompliancePacksTab({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();

  const installedQuery = useQuery({
    queryKey: ['compliance-packs-installed', projectId],
    queryFn: () => compliancePacksApi.listInstalled(projectId),
  });

  const enabledQuery = useQuery({
    queryKey: ['compliance-packs-enabled', projectId],
    queryFn: () => compliancePacksApi.listEnabledForProject(projectId),
  });

  const upsertMutation = useMutation({
    mutationFn: (body: { packId: string; enabled: boolean }) =>
      compliancePacksApi.upsert(projectId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['compliance-packs-enabled', projectId] });
    },
  });

  if (installedQuery.isLoading || enabledQuery.isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const installed = installedQuery.data ?? [];
  const enabled = enabledQuery.data ?? [];

  if (installed.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6 flex items-center gap-3 text-muted-foreground">
          <AlertTriangle className="size-5" />
          <span>{t('No compliance packs are installed in this engine.')}</span>
        </CardContent>
      </Card>
    );
  }

  const enabledByPackId = new Map<string, ProjectPackEnablement>();
  for (const row of enabled) enabledByPackId.set(row.packId, row);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="size-4" />
            {t('Compliance packs')}
          </CardTitle>
          <CardDescription>
            {t(
              'Toggle which domain-specific compliance rules apply to memories in this project. Changes propagate to the engine within ~30 seconds.',
            )}
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="flex flex-col gap-3">
        {installed.map((pack) => (
          <PackRow
            key={pack.id}
            pack={pack}
            enablement={enabledByPackId.get(pack.id)}
            onToggle={(next) =>
              upsertMutation.mutate({ packId: pack.id, enabled: next })
            }
            pending={
              upsertMutation.isPending &&
              upsertMutation.variables?.packId === pack.id
            }
          />
        ))}
      </div>
    </div>
  );
}

function PackRow({
  pack,
  enablement,
  onToggle,
  pending,
}: {
  pack: CompliancePackManifest;
  enablement: ProjectPackEnablement | undefined;
  onToggle: (next: boolean) => void;
  pending: boolean;
}) {
  const isEnabled = enablement?.enabled ?? false;

  return (
    <Card>
      <CardContent className="pt-5 flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-medium text-sm">{pack.id}</h3>
            <Badge variant="outline" className="text-xs">
              v{pack.version}
            </Badge>
            {isEnabled ? (
              <Badge variant="default" className="text-xs gap-1">
                <ShieldCheck className="size-3" />
                {t('Enabled')}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-xs gap-1">
                <ShieldOff className="size-3" />
                {t('Disabled')}
              </Badge>
            )}
          </div>
          {pack.description && (
            <p className="text-sm text-muted-foreground mb-2">{pack.description}</p>
          )}
          <div className="flex flex-wrap gap-1">
            {pack.regulatoryTags.map((tag) => (
              <Badge key={tag} variant="outline" className="text-xs">
                {tag}
              </Badge>
            ))}
            {pack.ownsClasses.map((cls) => (
              <Badge key={cls} variant="outline" className="text-xs">
                {cls}
              </Badge>
            ))}
          </div>
        </div>
        <Switch
          checked={isEnabled}
          disabled={pending}
          onCheckedChange={onToggle}
          aria-label={t('Toggle {packId}', { packId: pack.id }) as string}
        />
      </CardContent>
    </Card>
  );
}
