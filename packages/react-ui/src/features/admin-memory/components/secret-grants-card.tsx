import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { KeyRound } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  SecretAccessGrant,
  SecretGrantStatus,
  secretsApi,
} from '@/features/admin-memory/lib/secrets-api';

const STATUS_STYLE: Record<SecretGrantStatus, string> = {
  granted: 'text-emerald-600 border-emerald-600/30',
  denied: 'text-rose-600 border-rose-600/30',
  revoked: 'text-amber-600 border-amber-600/30',
  expired: 'text-muted-foreground border-border',
};

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '—';
}

export function SecretGrantsCard({ projectId }: { projectId: string }) {
  const q = useQuery({
    queryKey: ['secret-grants', projectId],
    queryFn: () => secretsApi.listGrants(projectId, { limit: 100 }),
  });

  const grants: SecretAccessGrant[] = q.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          {t('Secret Access Grants')}
        </CardTitle>
        <CardDescription>
          {t(
            'Every request an agent made for a stored secret — granted, denied, revoked, or expired. Scoped, time-boxed, and logged; the secret value is never exposed.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : q.error ? (
          <p className="text-sm text-rose-600">
            {String((q.error as Error)?.message ?? q.error)}
          </p>
        ) : grants.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {t(
              'No secret-access requests yet. Grants appear here when an agent uses the secrets_request tool.',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Secret')}</TableHead>
                  <TableHead>{t('Requested by')}</TableHead>
                  <TableHead>{t('Status')}</TableHead>
                  <TableHead>{t('Reason')}</TableHead>
                  <TableHead className="text-right">{t('Expires')}</TableHead>
                  <TableHead className="text-right">{t('Requested')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grants.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell className="font-medium">
                      {g.secretName}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {g.actor}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`capitalize ${STATUS_STYLE[g.status]}`}
                      >
                        {t(g.status)}
                      </Badge>
                      {g.status === 'denied' && g.denyReason ? (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({g.denyReason})
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell
                      className="max-w-[16rem] truncate text-muted-foreground"
                      title={g.reason ?? ''}
                    >
                      {g.reason ?? '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {when(g.expiresAt)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {when(g.created)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
