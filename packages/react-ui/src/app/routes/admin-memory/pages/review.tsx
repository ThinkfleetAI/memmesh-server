import {
  ClawdbotMemoryItem,
  MemoryReviewReason,
  Permission,
  ReviewQueueItem,
} from '@activepieces/shared';
import { t } from 'i18next';

import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConsolidationReviewTab } from '@/features/admin-memory/components/consolidation-review-tab';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { MemoryTable, useMemoryActions } from '../index';
import { AdminMemoryShell } from '../shell';

const REASON_META: Record<
  MemoryReviewReason,
  { label: string; variant: 'default' | 'outline' | 'destructive' }
> = {
  [MemoryReviewReason.PENDING]: { label: 'Pending', variant: 'outline' },
  [MemoryReviewReason.FLAGGED]: { label: 'Flagged', variant: 'destructive' },
  [MemoryReviewReason.LOW_CONFIDENCE]: {
    label: 'Low confidence',
    variant: 'outline',
  },
  [MemoryReviewReason.STALE]: { label: 'Stale', variant: 'outline' },
  // Induced procedures are a DIFFERENT review job from a pending fact: a fact
  // asks "is this true?", a procedure asks "is this how we actually do this,
  // and should a model be told to follow it?" — so it gets its own label rather
  // than being folded into Pending.
  [MemoryReviewReason.INDUCED_PROCEDURE]: {
    label: 'Induced procedure',
    variant: 'default',
  },
};

const REASON_ORDER: MemoryReviewReason[] = [
  MemoryReviewReason.PENDING,
  MemoryReviewReason.FLAGGED,
  MemoryReviewReason.LOW_CONFIDENCE,
  MemoryReviewReason.STALE,
  MemoryReviewReason.INDUCED_PROCEDURE,
];

export default function ReviewQueuePage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);

  const { data: reviewQueue = [], isLoading } =
    adminMemoryHooks.useReviewQueue(projectId);
  // Lightweight fetch just for the tab's pending-duplicates count badge; the tab
  // itself re-fetches its own data.
  const { data: dupData } = adminMemoryHooks.useConsolidationCandidates(
    projectId,
    { status: 'pending', limit: 1 },
  );
  const pendingDupes = dupData?.counts?.pending ?? 0;

  const {
    handleConfirm,
    handleReject,
    handleDelete,
    handleEdit,
    handlePromote,
    dialogs,
  } = useMemoryActions(projectId);

  const reasonById = new Map<string, MemoryReviewReason>(
    (reviewQueue as ReviewQueueItem[]).map((m) => [m.id, m.reviewReason]),
  );
  const counts = REASON_ORDER.map((reason) => ({
    reason,
    count: (reviewQueue as ReviewQueueItem[]).filter(
      (m) => m.reviewReason === reason,
    ).length,
  })).filter((c) => c.count > 0);

  const reasonFor = (m: ClawdbotMemoryItem) => {
    const reason = reasonById.get(m.id);
    if (!reason) return null;
    const meta = REASON_META[reason];
    return (
      <Badge variant={meta.variant} className="text-[10px]">
        {t(meta.label)}
      </Badge>
    );
  };

  return (
    <AdminMemoryShell>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">{t('Review Queue')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Everything the system is unsure about — memories awaiting confirmation, plus near-duplicate memories to merge or keep apart.',
          )}
        </p>
      </div>

      <Tabs defaultValue="memories">
        <TabsList>
          <TabsTrigger value="memories" className="gap-2">
            {t('Memories')}
            {reviewQueue.length > 0 && (
              <Badge variant="outline">{reviewQueue.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="duplicates" className="gap-2">
            {t('Duplicates')}
            {pendingDupes > 0 && <Badge variant="outline">{pendingDupes}</Badge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="memories" className="mt-4">
          {counts.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {counts.map(({ reason, count }) => (
                <Badge
                  key={reason}
                  variant={REASON_META[reason].variant}
                  className="gap-1 text-xs"
                >
                  {t(REASON_META[reason].label)}
                  <span className="font-semibold">{count}</span>
                </Badge>
              ))}
            </div>
          )}

          <MemoryTable
            memories={reviewQueue}
            isLoading={isLoading}
            onEdit={handleEdit}
            onConfirm={handleConfirm}
            onReject={handleReject}
            onPromote={handlePromote}
            onDelete={handleDelete}
            canManagePolicy={canManagePolicy}
            reasonFor={reasonFor}
          />
        </TabsContent>

        <TabsContent value="duplicates" className="mt-4">
          <ConsolidationReviewTab projectId={projectId} />
        </TabsContent>
      </Tabs>

      {dialogs}
    </AdminMemoryShell>
  );
}
