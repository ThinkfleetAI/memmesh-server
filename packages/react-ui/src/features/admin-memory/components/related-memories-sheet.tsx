import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Network } from 'lucide-react';
import React from 'react';

import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { memorySotaApi } from '@/features/admin-memory/lib/memory-sota-api';

/**
 * Related-memories sidebar — anticipatory retrieval made visible. Given a seed
 * memory, spreading-activation prefetch surfaces the memories linked to the
 * same knowledge-graph entities, ranked by association: "what you'll likely
 * need next" alongside what you're looking at.
 */
export function RelatedMemoriesSheet({
  projectId,
  seedMemoryId,
  open,
  onOpenChange,
}: {
  projectId: string;
  seedMemoryId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const related = useQuery({
    queryKey: ['prefetch-related', projectId, seedMemoryId],
    enabled: open && !!seedMemoryId,
    queryFn: () =>
      memorySotaApi.prefetchRelated(projectId, {
        seedMemoryIds: [seedMemoryId as string],
        limit: 20,
      }),
  });

  const items = related.data ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[26rem] sm:max-w-[26rem]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Network className="size-4 text-primary" />
            {t('Related memories')}
          </SheetTitle>
          <SheetDescription>
            {t('Connected through the knowledge graph, ranked by association.')}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="mt-4 h-[calc(100vh-8rem)] pr-3">
          <div className="space-y-2">
            {related.isLoading && (
              <>
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </>
            )}
            {!related.isLoading && items.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('No related memories found for this item.')}
              </p>
            )}
            {items.map((m) => (
              <div key={m.id} className="rounded-md border bg-muted/30 p-3">
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-normal">
                    {m.type}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t('importance {n}', { n: Math.round(m.importance ?? 0) })}
                  </span>
                </div>
                <p className="text-sm text-foreground">{m.content}</p>
              </div>
            ))}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
