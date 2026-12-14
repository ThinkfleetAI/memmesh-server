import {
  ClawdbotMemoryItem,
  MemoryScope,
  MemoryStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronUp,
  Clock,
  Edit2,
  Globe,
  Layers,
  Shield,
  Trash2,
  XCircle,
} from 'lucide-react';
import React, { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { toast } from 'sonner';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { formatUtils } from '@/lib/utils';

import { AdminMemoryShell } from './shell';

// ─── Helpers ────────────────────────────────────────────────────────

export function scopeIcon(scope: MemoryScope) {
  switch (scope) {
    case MemoryScope.PLATFORM:
      return <Globe className="size-3.5" />;
    case MemoryScope.PROJECT:
      return <Layers className="size-3.5" />;
    case MemoryScope.AGENT:
      return <Brain className="size-3.5" />;
    case MemoryScope.USER:
      return <Shield className="size-3.5" />;
    default:
      return <Clock className="size-3.5" />;
  }
}

export function statusBadge(status: MemoryStatus) {
  const variants: Record<
    MemoryStatus,
    { variant: 'default' | 'outline' | 'destructive' | 'accent'; icon: React.ReactNode }
  > = {
    [MemoryStatus.CONFIRMED]: {
      variant: 'default',
      icon: <CheckCircle2 className="size-3" />,
    },
    [MemoryStatus.PENDING]: {
      variant: 'outline',
      icon: <Clock className="size-3" />,
    },
    [MemoryStatus.REJECTED]: {
      variant: 'destructive',
      icon: <XCircle className="size-3" />,
    },
    [MemoryStatus.SUPERSEDED]: {
      variant: 'outline',
      icon: <ChevronUp className="size-3" />,
    },
  };
  const v = variants[status];
  return (
    <Badge variant={v.variant} className="gap-1 text-xs">
      {v.icon}
      {status}
    </Badge>
  );
}

function truncate(str: string, len: number) {
  return str.length > len ? str.slice(0, len) + '...' : str;
}

// ─── Stats Cards ────────────────────────────────────────────────────

export function StatsCards({ projectId }: { projectId: string }) {
  const { data: stats, isLoading } = adminMemoryHooks.useStats(projectId);

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) return null;

  const cards = [
    {
      title: t('Total Memories'),
      value: stats.total,
      icon: <Brain className="size-4 text-muted-foreground" />,
    },
    {
      title: t('Pending Review'),
      value: stats.pendingReview,
      icon: <Clock className="size-4 text-orange-500" />,
      highlight: stats.pendingReview > 0,
    },
    {
      title: t('Flagged'),
      value: stats.flagged,
      icon: <AlertTriangle className="size-4 text-red-500" />,
      highlight: stats.flagged > 0,
    },
    {
      title: t('Confirmed'),
      value: stats.byStatus?.confirmed ?? 0,
      icon: <CheckCircle2 className="size-4 text-green-500" />,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      {cards.map((card) => (
        <Card
          key={card.title}
          className={card.highlight ? 'border-orange-300 dark:border-orange-700' : ''}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">
              {card.title}
            </CardTitle>
            {card.icon}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{card.value}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ─── Scope Distribution ─────────────────────────────────────────────

export function ScopeDistribution({ projectId }: { projectId: string }) {
  const { data: stats } = adminMemoryHooks.useStats(projectId);
  if (!stats || stats.total === 0) return null;

  const scopes = [
    MemoryScope.PLATFORM,
    MemoryScope.PROJECT,
    MemoryScope.AGENT,
    MemoryScope.USER,
    MemoryScope.SESSION,
  ];

  return (
    <div className="flex items-center gap-4 mb-6 flex-wrap">
      {scopes.map((scope) => {
        const count = stats.byScope[scope] ?? 0;
        if (count === 0) return null;
        const pct = Math.round((count / stats.total) * 100);
        return (
          <div
            key={scope}
            className="flex items-center gap-1.5 text-sm text-muted-foreground"
          >
            {scopeIcon(scope as MemoryScope)}
            <span className="capitalize">{scope}</span>
            <span className="font-medium text-foreground">{count}</span>
            <span className="text-xs">({pct}%)</span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Memory Table ───────────────────────────────────────────────────

export function MemoryTable({
  memories,
  isLoading,
  onEdit,
  onConfirm,
  onReject,
  onPromote,
  onDelete,
  // Steward-only actions (adjudicate + promote) require MANAGE_MEMORY_POLICY.
  // Editors can still edit/delete; they just can't confirm/reject/promote.
  canManagePolicy = false,
  // Optional per-row annotation (e.g. the review-queue reason). Returns a node
  // to render under the content, or null to render nothing for that row.
  reasonFor,
}: {
  memories: ClawdbotMemoryItem[];
  isLoading: boolean;
  onEdit: (m: ClawdbotMemoryItem) => void;
  onConfirm: (id: string) => void;
  onReject: (id: string) => void;
  onPromote: (m: ClawdbotMemoryItem) => void;
  onDelete: (id: string) => void;
  canManagePolicy?: boolean;
  reasonFor?: (m: ClawdbotMemoryItem) => React.ReactNode;
}) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (memories.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <Brain className="size-12 mb-4 opacity-50" />
        <p className="text-lg font-medium">{t('No memories found')}</p>
        <p className="text-sm">
          {t('Memories will appear here as agents learn from conversations')}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[100px]">{t('Scope')}</TableHead>
            <TableHead className="w-[80px]">{t('Type')}</TableHead>
            <TableHead>{t('Content')}</TableHead>
            <TableHead className="w-[100px]">{t('Status')}</TableHead>
            <TableHead className="w-[80px] text-center">
              {t('Importance')}
            </TableHead>
            <TableHead className="w-[80px] text-center">
              {t('Confidence')}
            </TableHead>
            <TableHead className="w-[60px] text-center">
              {t('Flags')}
            </TableHead>
            <TableHead className="w-[120px]">{t('Created')}</TableHead>
            <TableHead className="w-[160px] text-right">
              {t('Actions')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {memories.map((memory) => (
            <TableRow key={memory.id}>
              <TableCell>
                <div className="flex items-center gap-1.5">
                  {scopeIcon(memory.scope)}
                  <span className="capitalize text-xs">{memory.scope}</span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className="text-xs capitalize">
                  {memory.type}
                </Badge>
              </TableCell>
              <TableCell>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="text-sm cursor-default">
                      {truncate(memory.content, 80)}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent
                    side="bottom"
                    className="max-w-md whitespace-pre-wrap"
                  >
                    {memory.content}
                  </TooltipContent>
                </Tooltip>
                {reasonFor && <div className="mt-1">{reasonFor(memory)}</div>}
              </TableCell>
              <TableCell>{statusBadge(memory.status)}</TableCell>
              <TableCell className="text-center">
                <span className="text-sm font-medium">{memory.importance}</span>
              </TableCell>
              <TableCell className="text-center">
                <span
                  className={`text-sm font-medium ${
                    memory.confidence < 0.7
                      ? 'text-orange-500'
                      : 'text-green-600'
                  }`}
                >
                  {(memory.confidence * 100).toFixed(0)}%
                </span>
              </TableCell>
              <TableCell className="text-center">
                {memory.negativeRatingCount > 0 && (
                  <Badge
                    variant={
                      memory.negativeRatingCount >= 3
                        ? 'destructive'
                        : 'outline'
                    }
                    className="text-xs"
                  >
                    {memory.negativeRatingCount}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {formatUtils.formatDate(new Date(memory.created))}
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  {canManagePolicy && memory.status === MemoryStatus.PENDING && (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onConfirm(memory.id)}
                          >
                            <CheckCircle2 className="size-3.5 text-green-600" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('Confirm')}</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onReject(memory.id)}
                          >
                            <XCircle className="size-3.5 text-red-500" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('Reject')}</TooltipContent>
                      </Tooltip>
                    </>
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onEdit(memory)}
                      >
                        <Edit2 className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('Edit')}</TooltipContent>
                  </Tooltip>
                  {canManagePolicy && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => onPromote(memory)}
                        >
                          <ChevronUp className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('Promote')}</TooltipContent>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => onDelete(memory.id)}
                      >
                        <Trash2 className="size-3.5 text-red-500" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('Delete')}</TooltipContent>
                  </Tooltip>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ─── Create / Edit Dialog ───────────────────────────────────────────

export function MemoryDialog({
  open,
  onOpenChange,
  memory,
  projectId,
  brainId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memory: ClawdbotMemoryItem | null;
  projectId: string;
  // When set, newly-created memory is tagged to this brain (keeps it in the
  // brain's content, not the working-memory view).
  brainId?: string;
}) {
  const isEdit = !!memory;
  const createMutation = adminMemoryHooks.useCreate(projectId);
  const updateMutation = adminMemoryHooks.useUpdate(projectId);

  const [content, setContent] = useState(memory?.content ?? '');
  const [type, setType] = useState(memory?.type ?? 'fact');
  const [scope, setScope] = useState(memory?.scope ?? MemoryScope.PROJECT);
  const [importance, setImportance] = useState(
    String(memory?.importance ?? 5),
  );
  const [category, setCategory] = useState(memory?.category ?? '');

  React.useEffect(() => {
    if (memory) {
      setContent(memory.content);
      setType(memory.type);
      setScope(memory.scope);
      setImportance(String(memory.importance));
      setCategory(memory.category ?? '');
    } else {
      setContent('');
      setType('fact');
      setScope(MemoryScope.PROJECT);
      setImportance('5');
      setCategory('');
    }
  }, [memory]);

  const handleSubmit = async () => {
    if (!content.trim()) return;

    try {
      if (isEdit && memory) {
        await updateMutation.mutateAsync({
          memoryId: memory.id,
          request: {
            content: content.trim(),
            type: type as any,
            scope: scope as any,
            importance: parseInt(importance, 10),
            ...(category ? { category } : {}),
          },
        });
        toast.success(t('Memory updated'));
      } else {
        await createMutation.mutateAsync({
          content: content.trim(),
          type: type as any,
          scope,
          importance: parseInt(importance, 10),
          ...(category ? { category } : {}),
          ...(brainId ? { brainId } : {}),
        });
        toast.success(t('Memory created'));
      }
      onOpenChange(false);
    } catch {
      toast.error(t('Failed to save memory'));
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? t('Edit Memory') : t('Create Memory')}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label>{t('Content')}</Label>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('Enter the memory content...')}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>{t('Type')}</Label>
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
                  ].map((t) => (
                    <SelectItem key={t} value={t}>
                      <span className="capitalize">{t}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>{t('Scope')}</Label>
              <Select value={scope} onValueChange={(v) => setScope(v as MemoryScope)}>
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
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>{t('Importance (1-10)')}</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={importance}
                onChange={(e) => setImportance(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>{t('Category (optional)')}</Label>
              <Input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. compliance, client"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !content.trim()}>
            {isPending
              ? t('Saving...')
              : isEdit
                ? t('Save Changes')
                : t('Create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Promote Dialog ─────────────────────────────────────────────────

export function PromoteDialog({
  open,
  onOpenChange,
  memory,
  projectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memory: ClawdbotMemoryItem | null;
  projectId: string;
}) {
  const promoteMutation = adminMemoryHooks.usePromote(projectId);
  const [targetScope, setTargetScope] = useState(MemoryScope.PLATFORM);

  const handlePromote = async () => {
    if (!memory) return;
    try {
      await promoteMutation.mutateAsync({
        memoryId: memory.id,
        targetScope,
      });
      toast.success(t('Memory promoted to ') + targetScope);
      onOpenChange(false);
    } catch {
      toast.error(t('Failed to promote memory'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{t('Promote Memory')}</DialogTitle>
        </DialogHeader>
        <div className="py-4">
          <p className="text-sm text-muted-foreground mb-4">
            {t('Copy this memory to a different scope level. The original will be preserved.')}
          </p>
          {memory && (
            <div className="bg-muted rounded-md p-3 mb-4 text-sm">
              {truncate(memory.content, 120)}
            </div>
          )}
          <div className="grid gap-2">
            <Label>{t('Target Scope')}</Label>
            <Select
              value={targetScope}
              onValueChange={(v) => setTargetScope(v as MemoryScope)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.values(MemoryScope)
                  .filter((s) => s !== memory?.scope)
                  .map((s) => (
                    <SelectItem key={s} value={s}>
                      <span className="capitalize">{s}</span>
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={handlePromote}
            disabled={promoteMutation.isPending}
          >
            {promoteMutation.isPending ? t('Promoting...') : t('Promote')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Shared memory actions hook ─────────────────────────────────────
//
// Encapsulates the dialog state + confirm/reject/delete/edit/promote/create
// handlers shared between the Memories and Review pages. Render the returned
// `dialogs` element once inside the consuming page so the dialogs are mounted.

export function useMemoryActions(projectId: string, brainId?: string) {
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [promoteDialogOpen, setPromoteDialogOpen] = useState(false);
  const [selectedMemory, setSelectedMemory] =
    useState<ClawdbotMemoryItem | null>(null);

  const confirmMutation = adminMemoryHooks.useConfirm(projectId);
  const deleteMutation = adminMemoryHooks.useDelete(projectId);

  const handleConfirm = async (id: string) => {
    try {
      await confirmMutation.mutateAsync({
        memoryId: id,
        status: MemoryStatus.CONFIRMED,
      });
      toast.success(t('Memory confirmed'));
    } catch {
      toast.error(t('Failed to confirm memory'));
    }
  };

  const handleReject = async (id: string) => {
    try {
      await confirmMutation.mutateAsync({
        memoryId: id,
        status: MemoryStatus.REJECTED,
      });
      toast.success(t('Memory rejected'));
    } catch {
      toast.error(t('Failed to reject memory'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      toast.success(t('Memory deleted'));
    } catch {
      toast.error(t('Failed to delete memory'));
    }
  };

  const handleEdit = (m: ClawdbotMemoryItem) => {
    setSelectedMemory(m);
    setEditDialogOpen(true);
  };

  const handlePromote = (m: ClawdbotMemoryItem) => {
    setSelectedMemory(m);
    setPromoteDialogOpen(true);
  };

  const handleCreate = () => {
    setSelectedMemory(null);
    setEditDialogOpen(true);
  };

  const dialogs = (
    <>
      <MemoryDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        memory={selectedMemory}
        projectId={projectId}
        brainId={brainId}
      />
      <PromoteDialog
        open={promoteDialogOpen}
        onOpenChange={setPromoteDialogOpen}
        memory={selectedMemory}
        projectId={projectId}
      />
    </>
  );

  return {
    handleConfirm,
    handleReject,
    handleDelete,
    handleEdit,
    handlePromote,
    handleCreate,
    dialogs,
  };
}

// ─── Main Page (Dashboard route) ────────────────────────────────────
//
// Default export = the Dashboard sub-route (`/agent-memory`). All other
// sections are their own routed pages wrapped in <AdminMemoryShell>. This
// page renders the shell directly so the route table can mount it as-is.

export default function AdminMemoryPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;

  return (
    <AdminMemoryShell>
      <StatsCards projectId={projectId} />
      <ScopeDistribution projectId={projectId} />
      <AnalyticsTab projectId={projectId} />
    </AdminMemoryShell>
  );
}

// ─── Analytics Tab ──────────────────────────────────────────────────

export function AnalyticsTab({ projectId }: { projectId: string }) {
  const { data: stats, isLoading } = adminMemoryHooks.useStats(projectId);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[1, 2].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-40" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-40 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) return null;

  const scopeData = Object.entries(stats.byScope).sort(
    ([, a], [, b]) => b - a,
  );
  const statusData = Object.entries(stats.byStatus).sort(
    ([, a], [, b]) => b - a,
  );
  const maxScope = Math.max(...scopeData.map(([, v]) => v), 1);
  const maxStatus = Math.max(...statusData.map(([, v]) => v), 1);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t('By Scope')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {scopeData.map(([scope, count]) => (
              <div key={scope}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="capitalize flex items-center gap-1.5">
                    {scopeIcon(scope as MemoryScope)}
                    {scope}
                  </span>
                  <span className="font-medium">{count}</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all"
                    style={{
                      width: `${(count / maxScope) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t('By Status')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {statusData.map(([status, count]) => {
              const colors: Record<string, string> = {
                confirmed: 'bg-green-500',
                pending: 'bg-orange-500',
                rejected: 'bg-red-500',
                superseded: 'bg-gray-400',
              };
              return (
                <div key={status}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="capitalize">{status}</span>
                    <span className="font-medium">{count}</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${colors[status] ?? 'bg-primary'}`}
                      style={{
                        width: `${(count / maxStatus) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle className="text-sm">{t('Health Summary')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-3xl font-bold text-foreground">
                {stats.total}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('Total Memories')}
              </div>
            </div>
            <div>
              <div className="text-3xl font-bold text-green-600">
                {stats.total > 0
                  ? Math.round(
                      ((stats.byStatus.confirmed ?? 0) / stats.total) * 100,
                    )
                  : 0}
                %
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('Confirmed Rate')}
              </div>
            </div>
            <div>
              <div className="text-3xl font-bold text-orange-500">
                {stats.pendingReview}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('Needs Review')}
              </div>
            </div>
            <div>
              <div className="text-3xl font-bold text-red-500">
                {stats.flagged}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('Flagged by Users')}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
