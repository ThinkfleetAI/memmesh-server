import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ArrowRight,
  Check,
  Edit2,
  Pencil,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  type ClawdbotMemoryItem,
  MemoryScope,
  MemoryStatus,
} from '@activepieces/shared';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { RelatedMemoriesSheet } from '@/features/admin-memory/components/related-memories-sheet';
import {
  SupersededContent,
  SupersededNotice,
} from '@/features/admin-memory/components/supersession-display';

/**
 * Memory detail dialog — view, edit, approve/reject, promote, delete.
 *
 * Three modes:
 *   - view   — read-only summary (default)
 *   - edit   — change content/type/scope/importance/category
 *   - delete — confirm step before remove()
 *
 * Approve/reject is one-tap from view mode (status PENDING items show
 * Approve + Reject; CONFIRMED items show "Move to review" to flip
 * back to PENDING).
 *
 * Promote (cross-scope reassignment) is a scope dropdown in edit mode —
 * the engine treats it as a scope change rather than a separate flow.
 */
export function MemoryDetailDialog({
  memory,
  open,
  onOpenChange,
}: {
  memory: ClawdbotMemoryItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm-delete'>('view');
  const [relatedOpen, setRelatedOpen] = useState(false);

  // Edit form state — initialized from memory each time the dialog opens.
  const [content, setContent] = useState('');
  const [type, setType] = useState('fact');
  const [scope, setScope] = useState<MemoryScope>(MemoryScope.PROJECT);
  const [importance, setImportance] = useState('5');
  const [category, setCategory] = useState('');

  useEffect(() => {
    if (memory) {
      setContent(memory.content);
      setType(memory.type);
      setScope(memory.scope);
      setImportance(String(memory.importance));
      setCategory(memory.category ?? '');
      setMode('view');
    }
  }, [memory?.id, memory?.updated]);

  const updateMutation = adminMemoryHooks.useUpdate(projectId ?? '');
  const confirmMutation = adminMemoryHooks.useConfirm(projectId ?? '');
  const deleteMutation = adminMemoryHooks.useDelete(projectId ?? '');

  // The admin hooks invalidate the admin-memory keys but the
  // dashboard uses its own keys (memory-recent-list, etc.). Force
  // a broad memory refetch after any mutation so the dashboard
  // panels see the change immediately.
  const invalidateDashboard = () => {
    queryClient.invalidateQueries({
      predicate: (q) =>
        Array.isArray(q.queryKey) &&
        typeof q.queryKey[0] === 'string' &&
        q.queryKey[0].startsWith('memory'),
    });
  };

  if (!memory) return null;

  const subject =
    readMetadataSubject(memory.metadata) ??
    (memory.chatIdentityId
      ? { kind: 'contact', externalId: memory.chatIdentityId }
      : null);

  const isPending = memory.status === MemoryStatus.PENDING;
  const isConfirmed = memory.status === MemoryStatus.CONFIRMED;

  const handleSave = async () => {
    if (!content.trim()) return;
    try {
      await updateMutation.mutateAsync({
        memoryId: memory.id,
        request: {
          content: content.trim(),
          type: type as never,
          scope,
          importance: parseInt(importance, 10),
          ...(category ? { category } : {}),
        },
      });
      invalidateDashboard();
      toast.success(t('Memory updated') as string);
      setMode('view');
    } catch {
      toast.error(t('Failed to save memory') as string);
    }
  };

  const handleApprove = async () => {
    try {
      await confirmMutation.mutateAsync({
        memoryId: memory.id,
        status: MemoryStatus.CONFIRMED,
      });
      invalidateDashboard();
      toast.success(t('Memory approved') as string);
    } catch {
      toast.error(t('Failed to approve') as string);
    }
  };

  const handleReject = async () => {
    try {
      await confirmMutation.mutateAsync({
        memoryId: memory.id,
        status: MemoryStatus.REJECTED,
      });
      invalidateDashboard();
      toast.success(t('Memory rejected') as string);
      onOpenChange(false);
    } catch {
      toast.error(t('Failed to reject') as string);
    }
  };

  const handleMoveToReview = async () => {
    try {
      await confirmMutation.mutateAsync({
        memoryId: memory.id,
        status: MemoryStatus.PENDING,
      });
      invalidateDashboard();
      toast.success(t('Moved to review') as string);
    } catch {
      toast.error(t('Failed to update status') as string);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(memory.id);
      invalidateDashboard();
      toast.success(t('Memory deleted') as string);
      onOpenChange(false);
    } catch {
      toast.error(t('Failed to delete') as string);
    }
  };

  const saving =
    updateMutation.isPending ||
    confirmMutation.isPending ||
    deleteMutation.isPending;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base flex-wrap">
            <Badge variant="outline" className="font-mono">
              {memory.type}
            </Badge>
            {memory.category && (
              <Badge variant="outline">{memory.category}</Badge>
            )}
            <StatusBadge status={memory.status} />
            <span className="text-xs text-muted-foreground font-normal">
              imp {memory.importance.toFixed(1)} ·{' '}
              {new Date(memory.created).toLocaleString()}
            </span>
          </DialogTitle>
        </DialogHeader>

        {mode === 'confirm-delete' ? (
          <ConfirmDeleteBody
            memory={memory}
            onCancel={() => setMode('view')}
            onConfirm={handleDelete}
            pending={saving}
          />
        ) : mode === 'edit' ? (
          <EditBody
            content={content}
            setContent={setContent}
            type={type}
            setType={setType}
            scope={scope}
            setScope={setScope}
            importance={importance}
            setImportance={setImportance}
            category={category}
            setCategory={setCategory}
          />
        ) : (
          <ViewBody memory={memory} />
        )}

        <DialogFooter className="gap-2 flex-wrap sm:flex-nowrap">
          {mode === 'view' && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="mr-auto"
                onClick={() => setRelatedOpen(true)}
              >
                <ArrowRight className="size-3.5" /> {t('Related')}
              </Button>
              {isPending && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleReject}
                    disabled={saving}
                  >
                    <X className="size-3.5" /> {t('Reject')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleApprove}
                    disabled={saving}
                  >
                    <Check className="size-3.5" /> {t('Approve')}
                  </Button>
                </>
              )}
              {isConfirmed && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleMoveToReview}
                  disabled={saving}
                >
                  <AlertCircle className="size-3.5" />
                  {t('Move to review')}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode('edit')}
                disabled={saving}
              >
                <Pencil className="size-3.5" /> {t('Edit')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode('confirm-delete')}
                disabled={saving}
              >
                <Trash2 className="size-3.5" /> {t('Delete')}
              </Button>
              {subject && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(
                      `/projects/${projectId}/memory/subjects/${encodeURIComponent(subject.kind)}/${encodeURIComponent(subject.externalId)}`,
                    );
                  }}
                >
                  {t('Open subject')} <ArrowRight className="size-3" />
                </Button>
              )}
            </>
          )}
          {mode === 'edit' && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode('view')}
                disabled={saving}
              >
                {t('Cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving || !content.trim()}
              >
                <Edit2 className="size-3.5" /> {t('Save changes')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <RelatedMemoriesSheet
      projectId={projectId ?? ''}
      seedMemoryId={memory.id}
      open={relatedOpen}
      onOpenChange={setRelatedOpen}
    />
    </>
  );
}

function ViewBody({ memory }: { memory: ClawdbotMemoryItem }) {
  return (
    <div className="flex flex-col gap-4">
      <SupersededNotice item={memory} />
      <div>
        <div className="text-xs text-muted-foreground mb-1">{t('Content')}</div>
        <div className="text-sm whitespace-pre-wrap">
          <SupersededContent item={memory} />
        </div>
      </div>

      <Row label={t('Status')} value={memory.status} />
      <Row label={t('Scope')} value={memory.scope} />
      {memory.source && <Row label={t('Source')} value={memory.source} />}
      {memory.chatIdentityId && (
        <Row label={t('Chat identity')} value={memory.chatIdentityId} />
      )}
      {memory.confidence !== undefined && (
        <Row label={t('Confidence')} value={memory.confidence.toFixed(2)} />
      )}

      {memory.metadata !== null &&
        typeof memory.metadata === 'object' &&
        Object.keys(memory.metadata as Record<string, unknown>).length > 0 && (
          <div>
            <div className="text-xs text-muted-foreground mb-1">
              {t('Metadata')}
            </div>
            <pre className="text-xs bg-muted p-3 rounded overflow-x-auto">
              {JSON.stringify(memory.metadata, null, 2)}
            </pre>
          </div>
        )}
    </div>
  );
}

function EditBody({
  content,
  setContent,
  type,
  setType,
  scope,
  setScope,
  importance,
  setImportance,
  category,
  setCategory,
}: {
  content: string;
  setContent: (v: string) => void;
  type: string;
  setType: (v: string) => void;
  scope: MemoryScope;
  setScope: (v: MemoryScope) => void;
  importance: string;
  setImportance: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">{t('Content')}</Label>
        <Textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={4}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Type')}</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[
                'fact',
                'preference',
                'rule',
                'event',
                'insight',
                'observation',
                'correction',
                'summary',
              ].map((tt) => (
                <SelectItem key={tt} value={tt}>
                  <span className="capitalize">{tt}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Scope (reassign)')}</Label>
          <Select
            value={scope}
            onValueChange={(v) => setScope(v as MemoryScope)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.values(MemoryScope).map((s) => (
                <SelectItem key={s} value={s}>
                  <span className="capitalize">{s}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Importance (1-10)')}</Label>
          <Input
            type="number"
            min={1}
            max={10}
            value={importance}
            onChange={(e) => setImportance(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">{t('Category')}</Label>
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g. compliance, sales"
          />
        </div>
      </div>
    </div>
  );
}

function ConfirmDeleteBody({
  memory,
  onCancel,
  onConfirm,
  pending,
}: {
  memory: ClawdbotMemoryItem;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 py-2">
      <div className="text-sm">
        {t('Delete this memory? This cannot be undone.')}
      </div>
      <div className="text-xs text-muted-foreground bg-muted p-3 rounded">
        {memory.content}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={pending}>
          {t('Cancel')}
        </Button>
        <Button
          variant="destructive"
          size="sm"
          onClick={onConfirm}
          disabled={pending}
        >
          <Trash2 className="size-3.5" /> {t('Delete permanently')}
        </Button>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: MemoryStatus }) {
  if (status === MemoryStatus.PENDING) {
    return <Badge variant="outline">{t('Pending review')}</Badge>;
  }
  if (status === MemoryStatus.CONFIRMED) {
    return <Badge variant="default">{t('Confirmed')}</Badge>;
  }
  if (status === MemoryStatus.REJECTED) {
    return <Badge variant="destructive">{t('Rejected')}</Badge>;
  }
  return <Badge variant="outline">{status}</Badge>;
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between items-center gap-3 text-sm">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="font-mono text-xs">{value}</span>
    </div>
  );
}

function readMetadataSubject(
  metadata: unknown,
): { kind: string; externalId: string } | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const subject = (metadata as Record<string, unknown>).subject;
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
