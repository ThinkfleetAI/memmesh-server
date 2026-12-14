import { t } from 'i18next';
import { Download, Loader2, Package } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  adminMemoryApi,
  MemoryExport,
  MemoryExportFormat,
  MemoryExportStatus,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { formatUtils } from '@/lib/utils';

import { AdminMemoryShell } from '../shell';

const FORMATS: MemoryExportFormat[] = ['json', 'jsonl', 'csv'];

const STATUS_META: Record<
  MemoryExportStatus,
  { label: string; variant: 'success' | 'accent' | 'destructive' | 'outline' }
> = {
  completed: { label: 'Completed', variant: 'success' },
  running: { label: 'Running', variant: 'accent' },
  queued: { label: 'Queued', variant: 'outline' },
  failed: { label: 'Failed', variant: 'destructive' },
};

function formatBytes(n: number | null): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MemoryExportsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;

  const [format, setFormat] = useState<MemoryExportFormat>('json');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data: exports = [], isLoading } = adminMemoryHooks.useExports(projectId);
  const createExport = adminMemoryHooks.useCreateExport(projectId);

  const onCreate = async () => {
    try {
      await createExport.mutateAsync({ format });
      toast.success(t('Export started — it will appear below when ready.'));
    } catch {
      toast.error(t('Could not start the export'));
    }
  };

  const onDownload = async (row: MemoryExport) => {
    setDownloadingId(row.id);
    try {
      const blob = await adminMemoryApi.downloadExport(projectId, row.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `memory-export-${row.id}.${row.format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error(t('Could not download the export'));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <AdminMemoryShell>
      <div className="mb-4 flex items-center gap-2">
        <Package className="size-5" />
        <div>
          <h2 className="text-lg font-semibold">{t('Memory Exports')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'Export this project\'s entire memory corpus as a structured file. Exports run in the background; download them here when they finish.',
            )}
          </p>
        </div>
      </div>

      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <span className="text-sm font-medium">{t('New export')}</span>
          <div className="flex gap-1">
            {FORMATS.map((f) => (
              <Button
                key={f}
                variant={format === f ? 'default' : 'outline'}
                size="sm"
                className="uppercase"
                onClick={() => setFormat(f)}
              >
                {f}
              </Button>
            ))}
          </div>
          <Button
            size="sm"
            onClick={onCreate}
            disabled={createExport.isPending}
            className="ml-auto"
          >
            {createExport.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Package className="size-4" />
            )}
            {t('Create export')}
          </Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : exports.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {t('No exports yet. Create one above to get started.')}
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">{t('Format')}</th>
                <th className="py-2 pr-4 font-medium">{t('Status')}</th>
                <th className="py-2 pr-4 font-medium">{t('Memories')}</th>
                <th className="py-2 pr-4 font-medium">{t('Size')}</th>
                <th className="py-2 pr-4 font-medium">{t('Started')}</th>
                <th className="py-2 pr-4 font-medium">{t('Completed')}</th>
                <th className="py-2 pr-4 font-medium text-right">{t('Download')}</th>
              </tr>
            </thead>
            <tbody>
              {exports.map((row) => {
                const meta = STATUS_META[row.status];
                return (
                  <tr key={row.id} className="border-b last:border-b-0">
                    <td className="py-2 pr-4 uppercase">{row.format}</td>
                    <td className="py-2 pr-4">
                      <Badge variant={meta.variant} className="text-[10px]">
                        {t(meta.label)}
                      </Badge>
                      {row.status === 'failed' && row.error && (
                        <span
                          className="ml-2 text-xs text-muted-foreground"
                          title={row.error}
                        >
                          {row.error.slice(0, 60)}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4 tabular-nums">
                      {row.memoryCount?.toLocaleString() ?? '—'}
                    </td>
                    <td className="py-2 pr-4 tabular-nums">
                      {formatBytes(row.sizeBytes)}
                    </td>
                    <td className="py-2 pr-4 text-muted-foreground">
                      {formatUtils.formatDate(new Date(row.created))}
                    </td>
                    <td className="py-2 pr-4 text-muted-foreground">
                      {row.completed
                        ? formatUtils.formatDate(new Date(row.completed))
                        : '—'}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={
                          row.status !== 'completed' || downloadingId === row.id
                        }
                        onClick={() => onDownload(row)}
                      >
                        {downloadingId === row.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Download className="size-4" />
                        )}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AdminMemoryShell>
  );
}
