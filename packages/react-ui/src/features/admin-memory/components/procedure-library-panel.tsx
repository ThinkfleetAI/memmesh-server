import { Permission } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Download } from 'lucide-react';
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
import { Checkbox } from '@/components/ui/checkbox';
import { LoadingSpinner } from '@/components/ui/spinner';
import {
  adminMemoryApi,
  ProcedurePackSummary,
} from '@/features/admin-memory/lib/admin-memory-api';
import {
  ADMIN_MEMORY_QUERY_KEY,
  MEMORY_REVIEW_QUERY_KEY,
} from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';

export const PROCEDURE_PACKS_QUERY_KEY = ['procedure-packs'];

/**
 * The starter library — seed method for a brain that has none yet.
 *
 * The reasoning layer has a cold-start problem: procedures are induced from
 * verified traces, so a new project opens to an empty library, agents re-derive
 * approaches, and no distinctive traces accumulate. Seeding breaks that circle,
 * and more usefully gives a team something to EDIT — correcting "that is not
 * how we roll back" is far easier than authoring from a blank page, and the
 * correction is what makes the library theirs.
 *
 * The panel is emphatic that installs land PENDING, because the alternative
 * reading — that installing gives your agents a working runbook — is both the
 * intuitive one and wrong.
 */
export function ProcedureLibraryPanel({
  projectId,
  brainId,
}: {
  projectId: string;
  brainId?: string;
}) {
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery({
    queryKey: [...PROCEDURE_PACKS_QUERY_KEY, projectId],
    queryFn: () => adminMemoryApi.listProcedurePacks(projectId),
    enabled: !!projectId,
  });

  const packs = data?.packs ?? [];
  const byDomain = useMemo(() => {
    const groups = new Map<string, ProcedurePackSummary[]>();
    for (const pack of packs) {
      const list = groups.get(pack.domain) ?? [];
      list.push(pack);
      groups.set(pack.domain, list);
    }
    return [...groups.entries()];
  }, [packs]);

  const selectedCount = packs
    .filter((p) => selected.has(p.id))
    .reduce((sum, p) => sum + p.procedureCount, 0);

  const install = useMutation({
    mutationFn: () =>
      adminMemoryApi.installProcedurePacks(projectId, {
        packIds: [...selected],
        ...(brainId ? { brainId } : {}),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
      setSelected(new Set());
      if (result.installed === 0 && result.skipped > 0) {
        // Distinct from "nothing happened": everything selected was already
        // here, which is a success, not a no-op to puzzle over.
        toast.success(
          t('Already installed — {n} procedures were already in this project', {
            n: result.skipped,
          }),
        );
        return;
      }
      toast.success(t('{n} drafts created', { n: result.installed }));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Playbook library')}</CardTitle>
        <CardDescription>
          {t(
            'Ready-made playbooks for common jobs. Pick the areas your team works in.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Stated up front rather than in a footnote. The intuitive reading of
            "install" is that your agents now have these, and that reading is
            wrong in a way that matters. */}
        <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
          {t(
            'These describe how a job is usually done, not how you do it — expect names, tools and approval steps to be wrong. They arrive as drafts for you to edit.',
          )}
        </p>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
        ) : (
          <div className="space-y-4">
            {byDomain.map(([domain, domainPacks]) => (
              <div key={domain} className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {domain}
                </div>
                {domainPacks.map((pack) => (
                  <label
                    key={pack.id}
                    className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40"
                  >
                    <Checkbox
                      checked={selected.has(pack.id)}
                      disabled={!canManagePolicy || install.isPending}
                      onCheckedChange={() => toggle(pack.id)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{pack.name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {t('{n} playbooks', { n: pack.procedureCount })}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {pack.description}
                      </p>
                      {/* Why the domain fits, not just what is in it — so the
                          choice is informed rather than a checkbox exercise. */}
                      <p className="mt-1 text-[11px] italic leading-tight text-muted-foreground">
                        {pack.whyItFits}
                      </p>
                      <ul className="mt-1.5 space-y-0.5">
                        {pack.goals.map((goal) => (
                          <li
                            key={goal}
                            className="text-[11px] text-muted-foreground"
                          >
                            · {goal}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </label>
                ))}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={
              selected.size === 0 || install.isPending || !canManagePolicy
            }
            onClick={() => install.mutate()}
          >
            {install.isPending ? (
              <LoadingSpinner className="mr-2 size-4" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            {selected.size === 0
              ? t('Select packs to install')
              : t('Install {n} procedures for review', { n: selectedCount })}
          </Button>
          {!canManagePolicy && (
            <span className="text-xs text-muted-foreground">
              {t('You do not have permission to do this.')}
            </span>
          )}
        </div>

        {install.isError && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
            {t('That did not work')}: {(install.error as Error).message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
