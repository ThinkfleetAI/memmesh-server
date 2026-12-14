import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Clock, Brain } from 'lucide-react';
import React, { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { ClawdbotMemoryItem } from '@activepieces/shared';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';

import { MemoryDetailDialog } from './memory-detail-dialog';

/**
 * Recent memories panel — right column of the dashboard's main grid.
 * Shows the latest 20 memories ordered by creation. Each row is
 * clickable and opens the subject-detail page for the memory's
 * subject, with the memory pre-selected.
 */
export function RecentMemoriesPanel({ projectId }: { projectId: string }) {
  const [selected, setSelected] = useState<ClawdbotMemoryItem | null>(null);

  const recent = useQuery({
    queryKey: ['memory-recent-list', projectId],
    queryFn: () => adminMemoryApi.list(projectId, { limit: 20 }),
  });

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Clock className="size-4" />
          {t('Recent memories')}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto pt-0">
        {recent.isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : !recent.data || recent.data.length === 0 ? (
          <div className="text-sm text-muted-foreground py-6 text-center">
            {t('No memories yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {recent.data.map((m) => (
              <button
                key={m.id}
                onClick={() => setSelected(m)}
                className="flex flex-col items-start gap-1 py-2 px-2 -mx-2 rounded hover:bg-accent transition-colors text-left"
              >
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline" className="font-mono">
                    {m.type}
                  </Badge>
                  {m.category && (
                    <Badge variant="outline" className="text-xs">
                      {m.category}
                    </Badge>
                  )}
                  <span className="text-muted-foreground">
                    {formatTime(m.created)}
                  </span>
                </div>
                <div className="text-sm line-clamp-2">{m.content}</div>
                {m.chatIdentityId && (
                  <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Brain className="size-3" />
                    <span className="font-mono">{m.chatIdentityId}</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </CardContent>
      <MemoryDetailDialog
        memory={selected}
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </Card>
  );
}

function formatTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('just now') as string;
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return date.toLocaleDateString();
}
