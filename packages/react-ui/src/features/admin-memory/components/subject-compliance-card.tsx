import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  AlertTriangle,
  Download,
  EyeOff,
  FileSearch,
  Shield,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  compliancePacksApi,
  type HardDeleteResponse,
  type MemoryAuditEvent,
  type SubjectExportResponse,
} from '../lib/compliance-packs-api';

/**
 * Subject-level data subject rights (DSR) operator console.
 *
 *   - Export (Art. 15)      → downloads the engine-produced JSON bundle
 *                              containing every memory, pattern, observation,
 *                              event, and alert fire referencing the subject.
 *   - Audit trail (Art. 15) → shows "who accessed my data" for this subject.
 *   - Hard delete (Art. 17) → cascade-deletes everything tied to the subject.
 *                              Dry-run is the default (shows counts only); the
 *                              destructive run requires a typed reason and an
 *                              explicit confirm.
 *
 * Backed by /v1/projects/:projectId/memory-compliance/{export,audit,hard-delete}
 * — gRPC proxies into the Rust engine.
 */
export function SubjectComplianceCard({ projectId }: { projectId: string }) {
  const [subjectKind, setSubjectKind] = useState('');
  const [subjectExternalId, setSubjectExternalId] = useState('');
  const [submittedSubject, setSubmittedSubject] = useState<
    { kind: string; externalId: string } | null
  >(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteResult, setDeleteResult] = useState<HardDeleteResponse | null>(
    null,
  );

  const subjectValid =
    subjectKind.trim().length > 0 && subjectExternalId.trim().length > 0;

  const auditQuery = useQuery({
    queryKey: [
      'memory-compliance-audit',
      projectId,
      submittedSubject?.kind,
      submittedSubject?.externalId,
    ],
    queryFn: () =>
      compliancePacksApi.listAudit(projectId, {
        subjectKind: submittedSubject?.kind,
        subjectExternalId: submittedSubject?.externalId,
        limit: 200,
      }),
    enabled: !!submittedSubject,
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      compliancePacksApi.exportSubject(projectId, {
        kind: subjectKind.trim(),
        externalId: subjectExternalId.trim(),
      }),
    onSuccess: (data) => {
      downloadJson(
        `gdpr-export-${data.subject.kind}-${data.subject.externalId}-${new Date().toISOString().slice(0, 10)}.json`,
        data,
      );
      toast.success(
        t('Export ready ({n} records, downloaded)', {
          n: data.counts.memories + data.counts.observations + data.counts.events,
        }) as string,
      );
    },
    onError: (err) => {
      toast.error(
        ((err as Error)?.message ?? t('Export failed')) as string,
      );
    },
  });

  const dryRunMutation = useMutation({
    mutationFn: () =>
      compliancePacksApi.hardDeleteSubject(projectId, {
        subject: {
          kind: subjectKind.trim(),
          externalId: subjectExternalId.trim(),
        },
        reason: 'preview',
        dryRun: true,
      }),
    onSuccess: (data) => {
      setDeleteResult(data);
      setConfirmOpen(true);
    },
    onError: (err) => {
      toast.error(
        ((err as Error)?.message ?? t('Dry run failed')) as string,
      );
    },
  });

  const hardDeleteMutation = useMutation({
    mutationFn: () =>
      compliancePacksApi.hardDeleteSubject(projectId, {
        subject: {
          kind: subjectKind.trim(),
          externalId: subjectExternalId.trim(),
        },
        reason: deleteReason.trim(),
        dryRun: false,
      }),
    onSuccess: (data) => {
      toast.success(
        t('Erasure complete: {n} records removed', {
          n:
            data.memoriesDeleted +
            data.patternsDeleted +
            data.observationsDeleted +
            data.eventsDeleted +
            data.alertFiresDeleted,
        }) as string,
      );
      setConfirmOpen(false);
      setDeleteResult(null);
      setDeleteReason('');
      auditQuery.refetch();
    },
    onError: (err) => {
      toast.error(
        ((err as Error)?.message ?? t('Erasure failed')) as string,
      );
    },
  });

  const handleSearch = () => {
    if (!subjectValid) return;
    setSubmittedSubject({
      kind: subjectKind.trim(),
      externalId: subjectExternalId.trim(),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Shield className="size-4" />
          {t('Subject data rights (GDPR)')}
        </CardTitle>
        <CardDescription>
          {t(
            'Operator tools for handling data subject requests. Pick a subject (kind + external ID), then export, audit, or erase their memory footprint.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Subject kind')}</Label>
            <Input
              value={subjectKind}
              onChange={(e) => setSubjectKind(e.target.value)}
              placeholder="contact, patient, account, team, …"
              className="font-mono"
            />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label className="text-xs">{t('External ID')}</Label>
            <Input
              value={subjectExternalId}
              onChange={(e) => setSubjectExternalId(e.target.value)}
              placeholder="the stable identifier from your source system"
              className="font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={!subjectValid}
            onClick={handleSearch}
          >
            <FileSearch className="size-3.5" />
            {t('Load audit trail')}
          </Button>
          <Button
            variant="outline"
            disabled={!subjectValid || exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            <Download className="size-3.5" />
            {exportMutation.isPending
              ? t('Exporting…')
              : t('Export (Art. 15)')}
          </Button>
          <Button
            variant="destructive"
            disabled={!subjectValid || dryRunMutation.isPending}
            onClick={() => dryRunMutation.mutate()}
          >
            <Trash2 className="size-3.5" />
            {dryRunMutation.isPending
              ? t('Counting…')
              : t('Erase (Art. 17)…')}
          </Button>
        </div>

        {submittedSubject && (
          <AuditTrailTable
            isLoading={auditQuery.isLoading}
            events={auditQuery.data ?? []}
            subject={submittedSubject}
          />
        )}
      </CardContent>

      <EraseConfirmDialog
        open={confirmOpen}
        onOpenChange={(o) => {
          setConfirmOpen(o);
          if (!o) {
            setDeleteResult(null);
            setDeleteReason('');
          }
        }}
        preview={deleteResult}
        subject={{
          kind: subjectKind.trim(),
          externalId: subjectExternalId.trim(),
        }}
        reason={deleteReason}
        onReasonChange={setDeleteReason}
        onConfirm={() => hardDeleteMutation.mutate()}
        confirming={hardDeleteMutation.isPending}
      />
    </Card>
  );
}

function AuditTrailTable({
  isLoading,
  events,
  subject,
}: {
  isLoading: boolean;
  events: MemoryAuditEvent[];
  subject: { kind: string; externalId: string };
}) {
  if (isLoading) {
    return <Skeleton className="h-32 w-full" />;
  }
  if (events.length === 0) {
    return (
      <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground flex items-center gap-2">
        <EyeOff className="size-4" />
        {t('No audit events for this subject yet.')}
      </div>
    );
  }
  return (
    <div className="rounded-md border">
      <div className="px-3 py-2 border-b bg-muted/30 text-xs font-medium flex items-center gap-2">
        {t('Audit trail for')}{' '}
        <Badge variant="outline" className="font-mono">
          {subject.kind}:{subject.externalId}
        </Badge>
        <span className="text-muted-foreground ml-auto">
          {events.length} {t('events')}
        </span>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-44 text-xs">{t('Time')}</TableHead>
            <TableHead className="text-xs">{t('Actor')}</TableHead>
            <TableHead className="text-xs">{t('Event')}</TableHead>
            <TableHead className="text-xs">{t('Memories touched')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((ev) => (
            <TableRow key={ev.id}>
              <TableCell className="text-xs font-mono">
                {new Date(ev.created).toLocaleString()}
              </TableCell>
              <TableCell className="text-xs font-mono">{ev.actor}</TableCell>
              <TableCell className="text-xs">
                <Badge variant="outline" className="text-xs">
                  {ev.eventType}
                </Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {ev.memoryIds?.length ?? ev.resultCount ?? 0}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EraseConfirmDialog({
  open,
  onOpenChange,
  preview,
  subject,
  reason,
  onReasonChange,
  onConfirm,
  confirming,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: HardDeleteResponse | null;
  subject: { kind: string; externalId: string };
  reason: string;
  onReasonChange: (r: string) => void;
  onConfirm: () => void;
  confirming: boolean;
}) {
  const totalRecords = useMemo(() => {
    if (!preview) return 0;
    return (
      preview.memoriesDeleted +
      preview.patternsDeleted +
      preview.observationsDeleted +
      preview.eventsDeleted +
      preview.alertFiresDeleted
    );
  }, [preview]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-destructive" />
            {t('Confirm GDPR erasure')}
          </DialogTitle>
        </DialogHeader>
        <div className="text-sm space-y-3">
          <div>
            {t('Subject:')}{' '}
            <Badge variant="outline" className="font-mono">
              {subject.kind}:{subject.externalId}
            </Badge>
          </div>
          {preview && (
            <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
              <div className="font-medium text-foreground mb-1">
                {t('Preview (dry-run):')}
              </div>
              <div>
                {t('Memories')}: <span className="font-mono">{preview.memoriesDeleted}</span>
              </div>
              <div>
                {t('Patterns')}: <span className="font-mono">{preview.patternsDeleted}</span>
              </div>
              <div>
                {t('Observations')}: <span className="font-mono">{preview.observationsDeleted}</span>
              </div>
              <div>
                {t('Events')}: <span className="font-mono">{preview.eventsDeleted}</span>
              </div>
              <div>
                {t('Alert fires')}: <span className="font-mono">{preview.alertFiresDeleted}</span>
              </div>
              <div className="pt-1 border-t mt-2 font-medium">
                {t('Total')}: <span className="font-mono">{totalRecords}</span>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Reason (audit trail)')}</Label>
            <Textarea
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder={
                t(
                  'Required. e.g. "DSR-2026-0091: subject requested erasure 2026-06-09."',
                ) as string
              }
              rows={3}
            />
          </div>
          <div className="text-xs text-muted-foreground">
            {t(
              'This is irreversible. A tombstone audit row will be written; the underlying memories, patterns, and observations are permanently dropped.',
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={
              reason.trim().length === 0 ||
              totalRecords === 0 ||
              confirming
            }
            onClick={onConfirm}
          >
            <Trash2 className="size-3.5" />
            {confirming
              ? t('Erasing…')
              : t('Erase {n} records', { n: totalRecords })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function downloadJson(filename: string, payload: SubjectExportResponse) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
