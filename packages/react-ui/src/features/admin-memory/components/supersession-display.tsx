import { t } from 'i18next';
import { ArrowRight, History } from 'lucide-react';
import React from 'react';

import { ClawdbotMemoryItem, MemoryStatus } from '@activepieces/shared';

import { cn } from '@/lib/utils';

function isSuperseded(item: Pick<ClawdbotMemoryItem, 'status'>): boolean {
  return item.status === MemoryStatus.SUPERSEDED;
}

/**
 * Renders a memory's content, struck-through when the memory has been
 * superseded by belief revision (it's retained for history but no longer
 * current). Drop-in replacement for `{item.content}` in tables/cards.
 */
export function SupersededContent({
  item,
  className,
}: {
  item: Pick<ClawdbotMemoryItem, 'content' | 'status'>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        isSuperseded(item) && 'text-muted-foreground line-through',
        className,
      )}
    >
      {item.content}
    </span>
  );
}

/**
 * A small "this was superseded → replacement" banner for a memory detail view.
 * `replacement` is optional (there's no get-by-id route); when absent we show
 * the replacement id, when present its content — making self-correction visible
 * and trustworthy rather than a silent overwrite.
 */
export function SupersededNotice({
  item,
  replacement,
}: {
  item: Pick<ClawdbotMemoryItem, 'status' | 'supersededById'>;
  replacement?: Pick<ClawdbotMemoryItem, 'content'> | null;
}) {
  if (!isSuperseded(item) || !item.supersededById) return null;
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 text-sm">
      <History className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-500" />
      <div className="min-w-0">
        <p className="font-medium text-foreground">
          {t('Superseded by a newer fact')}
        </p>
        <div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
          <ArrowRight className="size-3 shrink-0" />
          {replacement ? (
            <span className="text-foreground">{replacement.content}</span>
          ) : (
            <span className="font-mono text-xs">{item.supersededById}</span>
          )}
        </div>
      </div>
    </div>
  );
}
