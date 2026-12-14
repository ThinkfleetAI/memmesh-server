import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Activity, Sparkles, TrendingUp } from 'lucide-react';
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';
import { MemoryItemType, MemoryStatus } from '@activepieces/shared';

/**
 * Project-wide behavior patterns panel. Lists every active
 * behavior_pattern memory in the project, grouped by subject so
 * the user can see at a glance which subjects have which patterns.
 *
 * Source: memory list with type filter — patterns are stored as
 * memory items of type="behavior_pattern". This avoids needing a
 * dedicated /patterns endpoint while the dashboard is still
 * shaking out.
 *
 * Clicking a pattern → opens its subject's detail page (the place
 * where predictions live).
 */
export function PatternsPanel({
  projectId,
  brainId,
}: {
  projectId: string;
  // When set, scope patterns to a single brain. Behavior patterns are
  // behavior_pattern memory items, which carry a strict brainId tag — so this
  // is real per-brain isolation (unlike the KG, whose entity brainId is only
  // "first-creating brain"). Omit for the project-wide view.
  brainId?: string;
}) {
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();

  const patterns = useQuery({
    queryKey: ['memory-behavior-patterns', projectId, brainId ?? null],
    queryFn: () =>
      adminMemoryApi.list(projectId, {
        type: MemoryItemType.BEHAVIOR_PATTERN,
        status: MemoryStatus.CONFIRMED,
        brainId,
        limit: 200,
      }),
  });

  // Filter to behavior_pattern items + extract subject + kind.
  const rows = (patterns.data ?? [])
    .filter((p) => p.type === 'behavior_pattern')
    .map((p) => {
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      const patternKind = typeof meta.patternKind === 'string' ? meta.patternKind : 'unknown';
      const summary =
        typeof meta.summary === 'string'
          ? meta.summary
          : typeof meta.segment === 'string'
            ? `RFM segment: ${meta.segment}`
            : p.content;
      const confidence =
        typeof p.confidence === 'number' ? p.confidence : 1.0;
      const subject = readSubject(meta);
      return {
        id: p.id,
        patternKind,
        summary,
        confidence,
        subject,
        created: p.created,
      };
    });

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <TrendingUp className="size-4" />
          {t('Behavior patterns')}
          {rows.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {rows.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto pt-0">
        {patterns.isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
            <Activity className="size-6 opacity-50" />
            <div className="text-center">
              {t('No active behavior patterns yet.')}
            </div>
            <div className="text-xs text-center max-w-xs">
              {t(
                'Patterns mine automatically once subjects have enough activity history. Seed memories with metadata.subject to start.',
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {rows.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  if (r.subject) {
                    navigate(
                      `/projects/${routeProjectId}/memory/subjects/${encodeURIComponent(r.subject.kind)}/${encodeURIComponent(r.subject.externalId)}`,
                    );
                  }
                }}
                className="flex flex-col items-start gap-1 py-2 px-2 -mx-2 rounded hover:bg-accent transition-colors text-left disabled:opacity-50"
                disabled={!r.subject}
              >
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline" className="font-mono">
                    {r.patternKind}
                  </Badge>
                  <span className="text-muted-foreground">
                    {(r.confidence * 100).toFixed(0)}% conf
                  </span>
                  {r.subject && (
                    <span className="text-muted-foreground font-mono">
                      · {r.subject.externalId}
                    </span>
                  )}
                </div>
                <div className="text-sm line-clamp-2">{r.summary}</div>
              </button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function readSubject(
  metadata: Record<string, unknown>,
): { kind: string; externalId: string } | null {
  const subject = metadata.subject;
  if (!subject || typeof subject !== 'object') return null;
  const s = subject as Record<string, unknown>;
  const kind = typeof s.kind === 'string' ? s.kind : null;
  const externalId =
    typeof s.externalId === 'string'
      ? s.externalId
      : typeof s.external_id === 'string'
        ? s.external_id
        : null;
  if (!kind || !externalId) return null;
  return { kind, externalId };
}
