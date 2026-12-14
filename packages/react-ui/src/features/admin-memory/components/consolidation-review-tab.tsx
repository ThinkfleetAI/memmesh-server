import { t } from 'i18next';
import { ArrowRight, Check, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CandidateStatus,
  CandidateVerdict,
  ConsolidationCandidate,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';

const VERDICT_META: Record<
  CandidateVerdict,
  { label: string; variant: 'success' | 'accent' | 'outline' }
> = {
  exact: { label: 'Exact duplicate', variant: 'success' },
  review: { label: 'Needs review', variant: 'accent' },
  numeric_template_diff: { label: 'Likely distinct', variant: 'outline' },
};

const STATUS_TABS: { key: CandidateStatus; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'applied', label: 'Merged' },
  { key: 'rejected', label: 'Kept apart' },
];

export function ConsolidationReviewTab({ projectId }: { projectId: string }) {
  const [status, setStatus] = useState<CandidateStatus>('pending');
  const { data, isLoading } = adminMemoryHooks.useConsolidationCandidates(
    projectId,
    { status, limit: 100 },
  );
  const approve = adminMemoryHooks.useApproveConsolidation(projectId);
  const reject = adminMemoryHooks.useRejectConsolidation(projectId);
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = data?.counts ?? {};
  const candidates = data?.candidates ?? [];

  const onApprove = async (ids: string[]) => {
    setBusyId(ids.length === 1 ? ids[0] : 'bulk');
    try {
      const r = await approve.mutateAsync(ids);
      toast.success(
        t('Merged {applied} duplicate(s)', { applied: r.applied }) as string,
      );
    } catch {
      toast.error(t('Could not apply the merge') as string);
    } finally {
      setBusyId(null);
    }
  };

  const onReject = async (ids: string[]) => {
    setBusyId(ids.length === 1 ? ids[0] : 'bulk');
    try {
      await reject.mutateAsync(ids);
      toast.success(t('Kept as separate memories') as string);
    } catch {
      toast.error(t('Could not update') as string);
    } finally {
      setBusyId(null);
    }
  };

  const pendingIds = candidates.map((c) => c.id);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground max-w-3xl">
        {t(
          'Near-duplicate memories. Approving merges the pair (the weaker copy is superseded, the stronger kept and reinforced); rejecting keeps both. Pairs marked “Likely distinct” share a template but differ in their numbers or dates — usually different facts, so review before merging.',
        )}
      </p>

      <div className="flex gap-2">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab.key}
            variant={status === tab.key ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatus(tab.key)}
          >
            {t(tab.label)}
            {counts[tab.key] != null && (
              <Badge variant="outline" className="ml-2">
                {counts[tab.key]}
              </Badge>
            )}
          </Button>
        ))}
      </div>

      {status === 'pending' && candidates.length > 0 && (
        <div className="flex gap-2">
          <Button
            variant="default"
            size="sm"
            disabled={busyId === 'bulk'}
            onClick={() => onApprove(pendingIds)}
          >
            {busyId === 'bulk' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Check className="size-4" />
            )}
            {t('Merge all shown')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busyId === 'bulk'}
            onClick={() => onReject(pendingIds)}
          >
            <X className="size-4" />
            {t('Keep all apart')}
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : candidates.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {status === 'pending'
              ? t('Nothing to review — no duplicate candidates are pending.')
              : t('No candidates in this state.')}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {candidates.map((c) => (
            <CandidateRow
              key={c.id}
              candidate={c}
              busy={busyId === c.id || busyId === 'bulk'}
              onApprove={() => onApprove([c.id])}
              onReject={() => onReject([c.id])}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CandidateRow({
  candidate,
  busy,
  onApprove,
  onReject,
}: {
  candidate: ConsolidationCandidate;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const meta = VERDICT_META[candidate.verdict];
  const pending = candidate.status === 'pending';
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <Badge variant={meta.variant}>{t(meta.label)}</Badge>
          <span className="text-xs text-muted-foreground">
            {(candidate.similarity * 100).toFixed(1)}% {t('similar')}
          </span>
          {candidate.reason && (
            <span className="text-xs text-muted-foreground truncate">
              · {candidate.reason}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
          <div className="rounded-md border bg-muted/40 p-3 text-sm">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
              {t('Would be merged away')}
            </div>
            {candidate.sourceText ?? candidate.sourceId}
          </div>
          <ArrowRight className="size-5 text-muted-foreground justify-self-center hidden md:block" />
          <div className="rounded-md border p-3 text-sm">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
              {t('Kept (survivor)')}
            </div>
            {candidate.targetText ?? candidate.targetId}
          </div>
        </div>

        {pending && (
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="outline" disabled={busy} onClick={onReject}>
              <X className="size-4" />
              {t('Keep both')}
            </Button>
            <Button size="sm" disabled={busy} onClick={onApprove}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
              {t('Merge')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
