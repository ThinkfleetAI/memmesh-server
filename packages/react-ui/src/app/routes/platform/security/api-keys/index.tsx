import { ApiKeyResponseWithoutValue } from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Key,
  Pencil,
  Plus,
  Trash,
  Hash,
  Tag,
  Clock,
  Shield,
  Folder,
} from 'lucide-react';
import { useState } from 'react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import LockedFeatureGuard from '@/app/components/locked-feature-guard';
import { EditApiKeyDialog } from '@/app/routes/platform/security/api-keys/edit-api-key-dialog';
import { NewApiKeyDialog } from '@/app/routes/platform/security/api-keys/new-api-key-dialog';
import { ConfirmationDeleteDialog } from '@/components/delete-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, RowDataWithActions } from '@/components/ui/data-table';
import { DataTableColumnHeader } from '@/components/ui/data-table/data-table-column-header';
import { FormattedDate } from '@/components/ui/formatted-date';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { apiKeyApi } from '@/features/platform-admin/lib/api-key-api';
import { platformHooks } from '@/hooks/platform-hooks';

function formatPermission(perm: string): string {
  return perm
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const ApiKeysPage = () => {
  const queryClient = useQueryClient();
  // Permissions are editable on the existing key — changing them must not force
  // a re-issue, which would break every consumer of the current secret.
  const [editingKey, setEditingKey] =
    useState<ApiKeyResponseWithoutValue | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['api-keys'],
    gcTime: 0,
    staleTime: 0,
    queryFn: () => apiKeyApi.list(),
  });

  const columns: ColumnDef<RowDataWithActions<ApiKeyResponseWithoutValue>>[] = [
    {
      accessorKey: 'id',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Id')} icon={Hash} />
      ),
      cell: ({ row }) => {
        return <div className="text-left">{row.original.id}</div>;
      },
    },
    {
      accessorKey: 'displayName',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Display Name')}
          icon={Tag}
        />
      ),
      cell: ({ row }) => {
        return <div className="text-left">{row.original.displayName}</div>;
      },
    },
    {
      accessorKey: 'permissions',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Permissions')}
          icon={Shield}
        />
      ),
      cell: ({ row }) => {
        const permissions = row.original.permissions;
        if (!permissions || permissions.length === 0) {
          return (
            <Badge variant="outline" className="text-xs">
              {t('Full Access')}
            </Badge>
          );
        }
        return (
          <div className="flex flex-wrap gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="accent" className="text-xs cursor-default">
                  {t('{count} permissions', { count: permissions.length })}
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-[250px]">
                <div className="space-y-1">
                  {permissions.map((p) => (
                    <div key={p} className="text-xs">
                      {formatPermission(p)}
                    </div>
                  ))}
                </div>
              </TooltipContent>
            </Tooltip>
          </div>
        );
      },
    },
    {
      accessorKey: 'projectIds',
      size: 180,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Project Scope')}
          icon={Folder}
        />
      ),
      cell: ({ row }) => {
        const projectIds = row.original.projectIds;
        if (!projectIds || projectIds.length === 0) {
          return (
            <Badge variant="outline" className="text-xs">
              {t('All Projects')}
            </Badge>
          );
        }
        // Show the project id inline so all info is visible without hovering.
        if (projectIds.length === 1) {
          return (
            <span className="text-xs font-mono text-muted-foreground">
              {projectIds[0]}
            </span>
          );
        }
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="accent" className="text-xs cursor-default">
                {t('{count} projects', { count: projectIds.length })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-[250px]">
              <div className="space-y-1">
                {projectIds.map((id) => (
                  <div key={id} className="text-xs font-mono">
                    {id}
                  </div>
                ))}
              </div>
            </TooltipContent>
          </Tooltip>
        );
      },
    },
    {
      accessorKey: 'created',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Created')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">
            <FormattedDate date={new Date(row.original.created)} />
          </div>
        );
      },
    },
    {
      accessorKey: 'lastUsedAt',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Last Used')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">
            {row.original.lastUsedAt ? (
              <FormattedDate date={new Date(row.original.lastUsedAt)} />
            ) : (
              t('Never')
            )}
          </div>
        );
      },
    },
  ];

  const { platform } = platformHooks.useCurrentPlatform();
  return (
    <LockedFeatureGuard
      featureKey="API"
      locked={!platform.plan.apiKeysEnabled}
      lockTitle={t('Enable API Keys')}
      lockDescription={t(
        'Create and manage API keys to access ThinkFleet APIs.',
      )}
      lockVideoUrl=""
    >
      <div className="flex-col w-full">
        <DashboardPageHeader
          title={t('API Keys')}
          description={t('Mange API keys')}
        >
          <NewApiKeyDialog
            onCreate={() =>
              queryClient.invalidateQueries({ queryKey: ['api-keys'] })
            }
          >
            <Button
              size="sm"
              className="flex items-center justify-center gap-2"
            >
              <Plus className="size-4" />
              {t('New Api Key')}
            </Button>
          </NewApiKeyDialog>
        </DashboardPageHeader>
        <DataTable
          emptyStateTextTitle={t('No API keys found')}
          emptyStateTextDescription={t(
            'Start by creating an API key to communicate with ThinkFleet APIs',
          )}
          emptyStateIcon={<Key className="size-14" />}
          page={data}
          isLoading={isLoading}
          columns={columns}
          actions={[
            (row) => (
              <div className="flex items-end justify-end">
                <Button
                  variant="ghost"
                  className="size-8 p-0"
                  title={t('Edit permissions')}
                  onClick={() => setEditingKey(row)}
                >
                  <Pencil className="size-4" />
                </Button>
              </div>
            ),
            (row) => {
              return (
                <div className="flex items-end justify-end">
                  <ConfirmationDeleteDialog
                    title={t('Delete API Key')}
                    message={t('Are you sure you want to delete this API key?')}
                    entityName={t('API Key')}
                    mutationFn={async () => {
                      await apiKeyApi.delete(row.id);
                      refetch();
                    }}
                    onError={() => {
                      internalErrorToast();
                    }}
                  >
                    <Button variant="ghost" className="size-8 p-0">
                      <Trash className="size-4 text-destructive" />
                    </Button>
                  </ConfirmationDeleteDialog>
                </div>
              );
            },
          ]}
        />

        <EditApiKeyDialog
          apiKey={editingKey}
          onOpenChange={(open) => !open && setEditingKey(null)}
          onUpdated={refetch}
        />
      </div>
    </LockedFeatureGuard>
  );
};

ApiKeysPage.displayName = 'ApiKeysPage';
export { ApiKeysPage };
