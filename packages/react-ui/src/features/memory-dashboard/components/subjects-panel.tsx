import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronRight, Search, Users } from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';

import { deriveSubjectsFromMemories } from '../lib/dashboard-derive';

/**
 * Subjects list — left column of the dashboard's main grid. Lists
 * the project's subjects with a search box at the top; each row is
 * clickable and opens the subject-detail child page.
 *
 * Source: derived from the recent memory list. Will move to a
 * dedicated /subjects backend endpoint when one exists.
 */
export function SubjectsPanel({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const [query, setQuery] = useState('');

  const recent = useQuery({
    queryKey: ['memory-recent-for-subjects-panel', projectId],
    queryFn: () => adminMemoryApi.list(projectId, { limit: 500 }),
  });

  const subjects = recent.data ? deriveSubjectsFromMemories(recent.data) : [];
  const filtered = query
    ? subjects.filter(
        (s) =>
          s.label.toLowerCase().includes(query.toLowerCase()) ||
          s.kind.toLowerCase().includes(query.toLowerCase()),
      )
    : subjects;

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Users className="size-4" />
          {t('Subjects')}
          {subjects.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {subjects.length}
            </Badge>
          )}
        </CardTitle>
        <div className="relative mt-2">
          <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('Search subjects...') as string}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto pt-0">
        {recent.isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-sm text-muted-foreground py-6 text-center">
            {query ? t('No subjects match.') : t('No subjects yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {filtered.map((s) => (
              <button
                key={`${s.kind}:${s.externalId}`}
                onClick={() =>
                  navigate(
                    `/projects/${routeProjectId}/memory/subjects/${encodeURIComponent(s.kind)}/${encodeURIComponent(s.externalId)}`,
                  )
                }
                className="flex items-center justify-between gap-2 py-2 px-2 -mx-2 rounded hover:bg-accent transition-colors text-left group"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs truncate">{s.label}</div>
                  <div className="text-xs text-muted-foreground flex items-center gap-2">
                    <span>{s.kind}</span>
                    <span>·</span>
                    <span>{s.memoryCount} mem.</span>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
