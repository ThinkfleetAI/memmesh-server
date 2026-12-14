import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  Permission,
  PlatformRole,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CheckIcon,
  Database,
  Globe,
  Info,
  Tag,
  Replace,
  Trash2,
  Plus,
  Clock,
  Activity,
  Workflow,
  Puzzle,
  User,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { NewConnectionDialog } from '@/app/connections/new-connection-dialog';
import { ProviderConnectionDialog, type ProviderInfo } from '@/app/connections/provider-connection-dialog';
import { ReconnectButtonDialog } from '@/app/connections/reconnect-button-dialog';
import { ReplaceConnectionsDialog } from '@/app/connections/replace-connections-dialog';
import { CopyTextTooltip } from '@/components/custom/clipboard/copy-text-tooltip';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { ConfirmationDeleteDialog } from '@/components/delete-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  BulkAction,
  CURSOR_QUERY_PARAM,
  DataTable,
  DataTableFilters,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/ui/data-table';
import { DataTableColumnHeader } from '@/components/ui/data-table/data-table-column-header';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormattedDate } from '@/components/ui/formatted-date';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/spinner';
import { StatusIconWithText } from '@/components/ui/status-icon-with-text';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { EditGlobalConnectionDialog } from '@/features/connections/components/edit-global-connection-dialog';
import { RenameConnectionDialog } from '@/features/connections/components/rename-connection-dialog';
import {
  appConnectionsMutations,
  appConnectionsQueries,
} from '@/features/connections/lib/app-connections-hooks';
import { api } from '@/lib/api';
import { appConnectionUtils } from '@/features/connections/lib/utils';
import PieceIconWithPieceName from '@/features/pieces/components/piece-icon-from-name';
import { piecesHooks } from '@/features/pieces/lib/pieces-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { ownerColumnHooks } from '@/hooks/owner-column-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/utils';

function AppConnectionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') ?? 'connections';

  const handleTabChange = (value: string) => {
    setSearchParams(
      (prev) => {
        const newParams = new URLSearchParams(prev);
        // Clear pagination/filters when switching tabs
        newParams.delete(CURSOR_QUERY_PARAM);
        newParams.delete(LIMIT_QUERY_PARAM);
        newParams.delete('status');
        newParams.delete('pieceName');
        newParams.delete('displayName');
        if (value === 'connections') {
          newParams.delete('tab');
        } else {
          newParams.set('tab', value);
        }
        return newParams;
      },
      { replace: true },
    );
  };

  return (
    <div className="flex-col w-full">
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="px-2">
          <TabsList>
            <TabsTrigger value="connections">
              {t('Connections')}
            </TabsTrigger>
            <TabsTrigger value="databases">
              <Database className="size-3.5 mr-1.5" />
              {t('Databases')}
            </TabsTrigger>
            <TabsTrigger value="oauth-services">
              <Globe className="size-3.5 mr-1.5" />
              {t('OAuth Services')}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="connections">
          <ConnectionsTab />
        </TabsContent>

        <TabsContent value="oauth-services">
          <OAuthServicesTab />
        </TabsContent>

        <TabsContent value="databases">
          <DatabasesTab />
        </TabsContent>

      </Tabs>
    </div>
  );
}

/* ─────────────────────────── Connections Tab ─────────────────────────── */

type ConnectionScopeFilter = 'all' | 'user' | 'project' | 'platform';

const SCOPE_SEGMENTS: Array<{
  value: ConnectionScopeFilter;
  icon: typeof User;
  label: string;
  description: string;
}> = [
  {
    value: 'all',
    icon: Puzzle,
    label: 'All',
    description: 'All connections you can access',
  },
  {
    value: 'user',
    icon: User,
    label: 'My Connections',
    description: 'Private — only you can see and use these',
  },
  {
    value: 'project',
    icon: Users,
    label: 'Team',
    description: 'Shared with everyone in this project',
  },
  {
    value: 'platform',
    icon: Globe,
    label: 'Global',
    description: 'Managed by your admin, available across projects',
  },
];

function ConnectionsTab() {
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const [selectedRows, setSelectedRows] = useState<
    Array<AppConnectionWithoutSensitiveData>
  >([]);
  const [scopeFilter, setScopeFilter] = useState<ConnectionScopeFilter>('all');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const { checkAccess } = useAuthorization();
  const userPlatformRole = userHooks.getCurrentUserPlatformRole();
  const location = useLocation();
  const { pieces } = piecesHooks.usePieces({});
  const pieceOptions = (pieces ?? []).map((piece) => ({
    label: piece.displayName,
    value: piece.name,
  }));
  const projectId = authenticationSession.getProjectId()!;

  const searchParams = new URLSearchParams(location.search);
  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limit = searchParams.get(LIMIT_QUERY_PARAM)
    ? parseInt(searchParams.get(LIMIT_QUERY_PARAM)!)
    : 10;
  const status = (searchParams.getAll('status') as AppConnectionStatus[]) ?? [];
  const pieceName = searchParams.get('pieceName') ?? undefined;
  const displayName = searchParams.get('displayName') ?? undefined;

  const {
    data: connections,
    isLoading: connectionsLoading,
    refetch,
  } = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      cursor,
      limit,
      status,
      pieceName,
      displayName,
    },
    extraKeys: [location.search, projectId],
  });

  const { mutateAsync: deleteConnections } =
    appConnectionsMutations.useBulkDeleteAppConnections(refetch);

  const currentUserId = authenticationSession.getCurrentUserId();

  const filteredData = useMemo(() => {
    if (!connections?.data) return undefined;
    const searchParams = new URLSearchParams(location.search);
    const ownerEmails = searchParams.getAll('owner');

    let filtered = connections.data;

    // Apply scope filter
    if (scopeFilter !== 'all') {
      const scopeMap: Record<string, AppConnectionScope> = {
        user: AppConnectionScope.USER,
        project: AppConnectionScope.PROJECT,
        platform: AppConnectionScope.PLATFORM,
      };
      const targetScope = scopeMap[scopeFilter];
      filtered = filtered.filter((conn) => conn.scope === targetScope);
    }

    // Apply owner email filter
    if (ownerEmails.length > 0) {
      filtered = filtered.filter(
        (conn) => conn.owner && ownerEmails.includes(conn.owner.email),
      );
    }

    return {
      data: filtered,
      next: connections.next,
      previous: connections.previous,
    };
  }, [connections, location.search, scopeFilter]);

  const userHasPermissionToWriteAppConnection = checkAccess(
    Permission.WRITE_APP_CONNECTION,
  );
  const { data: owners } = appConnectionsQueries.useConnectionsOwners();
  const filters: DataTableFilters<keyof AppConnectionWithoutSensitiveData>[] =
    ownerColumnHooks.useOwnerColumnFilter<AppConnectionWithoutSensitiveData>(
      [
        {
          type: 'select',
          title: t('Status'),
          accessorKey: 'status',
          options: Object.values(AppConnectionStatus).map((status) => {
            return {
              label: formatUtils.convertEnumToHumanReadable(status),
              value: status,
            };
          }),
          icon: CheckIcon,
        },
        {
          type: 'select',
          title: t('Integrations'),
          accessorKey: 'pieceName',
          icon: Puzzle,
          options: pieceOptions,
        },
        {
          type: 'input',
          title: t('Name'),
          accessorKey: 'displayName',
          icon: Tag,
        },
      ],
      4,
      owners,
    );

  const columns: ColumnDef<
    RowDataWithActions<AppConnectionWithoutSensitiveData>,
    unknown
  >[] = ownerColumnHooks.useOwnerColumn<AppConnectionWithoutSensitiveData>(
    [
      {
        accessorKey: 'pieceName',
        size: 150,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Integration')}
            icon={Puzzle}
          />
        ),
        cell: ({ row }) => {
          return (
            <div className="text-left">
              <PieceIconWithPieceName pieceName={row.original.pieceName} />
            </div>
          );
        },
      },
      {
        accessorKey: 'displayName',
        size: 200,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
        ),
        cell: ({ row }) => {
          const isPlatformConnection = row.original.scope === 'PLATFORM';
          return (
            <div className="flex items-center gap-2">
              {isPlatformConnection && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Globe className="w-4 h-4" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>
                      {t(
                        'This connection is global and can be managed in the platform admin',
                      )}
                    </p>
                  </TooltipContent>
                </Tooltip>
              )}

              <CopyTextTooltip
                title={t('External ID')}
                text={row.original.externalId || ''}
              >
                <div className="text-left truncate max-w-[120px] 2xl:max-w-[250px]">
                  {row.original.displayName}
                </div>
              </CopyTextTooltip>
            </div>
          );
        },
      },
      {
        accessorKey: 'status',
        size: 120,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Status')}
            icon={Activity}
          />
        ),
        cell: ({ row }) => {
          const status = row.original.status;
          const { variant, icon: Icon } =
            appConnectionUtils.getStatusIcon(status);
          return (
            <div className="text-left">
              <StatusIconWithText
                icon={Icon}
                text={formatUtils.convertEnumToHumanReadable(status)}
                variant={variant}
              />
            </div>
          );
        },
      },
      {
        accessorKey: 'updated',
        size: 150,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Connected At')}
            icon={Clock}
          />
        ),
        cell: ({ row }) => {
          return (
            <div className="text-left">
              <FormattedDate date={new Date(row.original.updated)} />
            </div>
          );
        },
      },
      {
        accessorKey: 'flowCount',
        size: 80,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Flows')}
            icon={Workflow}
          />
        ),
        cell: ({ row }) => {
          return (
            <div
              className="text-left underline cursor-pointer"
              onClick={() => {
                navigate(
                  `/flows?connectionExternalId=${row.original.externalId}`,
                );
              }}
            >
              {row.original.flowIds?.length}
            </div>
          );
        },
      },
      {
        id: 'actions',
        size: 100,
        cell: ({ row }) => {
          const isPlatformConnection =
            row.original.scope === AppConnectionScope.PLATFORM;
          const userHasPermissionToRename = isPlatformConnection
            ? userPlatformRole === PlatformRole.ADMIN
            : userHasPermissionToWriteAppConnection;
          const isOwner = row.original.ownerId === currentUserId;
          const canChangeScope = isOwner && row.original.scope !== AppConnectionScope.PLATFORM;
          return (
            <div className="flex items-center gap-2 justify-end">
              {canChangeScope && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <select
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs cursor-pointer"
                      value={row.original.scope}
                      onChange={async (e) => {
                        const newScope = e.target.value as AppConnectionScope;
                        try {
                          await api.patch(`/v1/app-connections/${row.original.id}/scope`, { scope: newScope });
                          refetch();
                        } catch (err) {
                          console.error('Failed to update scope:', err);
                        }
                      }}
                    >
                      <option value={AppConnectionScope.USER}>{t('Private')}</option>
                      <option value={AppConnectionScope.PROJECT}>{t('Team')}</option>
                    </select>
                  </TooltipTrigger>
                  <TooltipContent>{t('Change who can see this connection')}</TooltipContent>
                </Tooltip>
              )}
              {row.original.scope === AppConnectionScope.PLATFORM ? (
                <EditGlobalConnectionDialog
                  connectionId={row.original.id}
                  currentName={row.original.displayName}
                  projectIds={row.original.projectIds}
                  userHasPermissionToEdit={userHasPermissionToRename}
                  onEdit={() => {
                    refetch();
                  }}
                />
              ) : (
                <RenameConnectionDialog
                  connectionId={row.original.id}
                  currentName={row.original.displayName}
                  onRename={() => {
                    refetch();
                  }}
                  userHasPermissionToRename={userHasPermissionToRename}
                />
              )}
              <ReconnectButtonDialog
                hasPermission={userHasPermissionToRename}
                connection={row.original}
                onConnectionCreated={() => {
                  refetch();
                }}
              />
            </div>
          );
        },
      },
    ],
    4,
  );

  const bulkActions: BulkAction<AppConnectionWithoutSensitiveData>[] = useMemo(
    () => [
      {
        render: (_, resetSelection) => {
          return (
            <>
              {selectedRows.length > 0 && (
                <ConfirmationDeleteDialog
                  title={t('Delete Connections')}
                  message={t(
                    'Are you sure you want to delete these connections? This action cannot be undone.',
                  )}
                  warning={
                    <>
                      {t('Any flows currently using these connections')}{' '}
                      <strong>{t('will break immediately')}</strong>.{' '}
                      {t('Please proceed with caution.')}
                    </>
                  }
                  mutationFn={async () => {
                    await deleteConnections(selectedRows.map((row) => row.id));
                    refetch();
                    resetSelection();
                    setSelectedRows([]);
                  }}
                  entityName={t('connection')}
                  open={showDeleteDialog}
                  onOpenChange={setShowDeleteDialog}
                  showToast
                >
                  <Button
                    variant="destructive"
                    onClick={() => setShowDeleteDialog(true)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    {t('Delete')} ({selectedRows.length})
                  </Button>
                </ConfirmationDeleteDialog>
              )}
            </>
          );
        },
      },
      {
        render: () => {
          return (
            <div className="flex items-center gap-2">
              <PermissionNeededTooltip
                hasPermission={userHasPermissionToWriteAppConnection}
              >
                <ReplaceConnectionsDialog
                  projectId={projectId}
                  onConnectionMerged={() => {
                    setRefresh(refresh + 1);
                    refetch();
                  }}
                >
                  <Button
                    variant="outline"
                    disabled={!userHasPermissionToWriteAppConnection}
                  >
                    <Replace className="h-4 w-4" />
                    <span className="ml-2">{t('Replace')}</span>
                  </Button>
                </ReplaceConnectionsDialog>
              </PermissionNeededTooltip>
              <PermissionNeededTooltip
                hasPermission={userHasPermissionToWriteAppConnection}
              >
                <NewConnectionDialog
                  isGlobalConnection={false}
                  onConnectionCreated={() => {
                    setRefresh(refresh + 1);
                    refetch();
                  }}
                >
                  <Button
                    variant="default"
                    disabled={!userHasPermissionToWriteAppConnection}
                  >
                    <Plus className="h-4 w-4" /> {t('New Connection')}
                  </Button>
                </NewConnectionDialog>
              </PermissionNeededTooltip>
            </div>
          );
        },
      },
    ],
    [userHasPermissionToWriteAppConnection, selectedRows, showDeleteDialog],
  );

  const scopeCounts = useMemo(() => {
    if (!connections?.data) return { all: 0, user: 0, project: 0, platform: 0 };
    return {
      all: connections.data.length,
      user: connections.data.filter((c) => c.scope === AppConnectionScope.USER).length,
      project: connections.data.filter((c) => c.scope === AppConnectionScope.PROJECT).length,
      platform: connections.data.filter((c) => c.scope === AppConnectionScope.PLATFORM).length,
    };
  }, [connections]);

  const activeSegment = SCOPE_SEGMENTS.find((s) => s.value === scopeFilter)!;

  return (
    <div className="flex flex-col gap-4">
      {/* Scope segment control */}
      <div className="flex flex-col gap-2 px-2">
        <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1">
          {SCOPE_SEGMENTS.map((segment) => {
            const Icon = segment.icon;
            const count = scopeCounts[segment.value];
            const isActive = scopeFilter === segment.value;
            return (
              <button
                key={segment.value}
                onClick={() => setScopeFilter(segment.value)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="size-3.5" />
                {t(segment.label)}
                {count > 0 && (
                  <Badge variant={isActive ? 'default' : 'outline'} className="ml-1 h-5 min-w-[20px] px-1.5 text-xs">
                    {count}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground px-1">{t(activeSegment.description)}</p>
      </div>

      <DataTable
        emptyStateTextTitle={
          scopeFilter === 'user'
            ? t('No private connections')
            : scopeFilter === 'project'
            ? t('No team connections')
            : scopeFilter === 'platform'
            ? t('No global connections')
            : t('No connections found')
        }
        emptyStateTextDescription={
          scopeFilter === 'user'
            ? t('Connections you create \"just for me\" appear here. They are not visible to your team.')
            : scopeFilter === 'project'
            ? t('Team connections are shared with everyone in this project.')
            : scopeFilter === 'platform'
            ? t('Global connections are managed by your admin in the platform settings.')
            : t('Come back later when you create an automation to manage your connections')
        }
        emptyStateIcon={
          scopeFilter === 'user' ? <User className="size-14" /> :
          scopeFilter === 'project' ? <Users className="size-14" /> :
          scopeFilter === 'platform' ? <Globe className="size-14" /> :
          <Globe className="size-14" />
        }
        columns={columns}
        page={filteredData}
        isLoading={connectionsLoading}
        filters={filters}
        selectColumn={true}
        onSelectedRowsChange={setSelectedRows}
        bulkActions={bulkActions}
      />
    </div>
  );
}

/* ─────────────────────── Databases Tab ─────────────────────── */

const DATABASE_PIECE_NAMES = [
  '@activepieces/piece-postgres',
  '@activepieces/piece-mysql',
  '@activepieces/piece-mongodb',
  '@activepieces/piece-mssql',
  '@activepieces/piece-snowflake',
  '@activepieces/piece-oracle-database',
  '@activepieces/piece-bigquery',
  '@activepieces/piece-supabase',
  '@activepieces/piece-mariadb',
  '@activepieces/piece-redshift',
  '@activepieces/piece-clickhouse',
  '@activepieces/piece-db2',
  '@activepieces/piece-cockroachdb',
  '@activepieces/piece-sap',
];

function DatabasesTab() {
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const { checkAccess } = useAuthorization();
  const userPlatformRole = userHooks.getCurrentUserPlatformRole();
  const location = useLocation();
  const projectId = authenticationSession.getProjectId()!;

  const searchParams = new URLSearchParams(location.search);
  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limit = searchParams.get(LIMIT_QUERY_PARAM)
    ? parseInt(searchParams.get(LIMIT_QUERY_PARAM)!)
    : 10;

  const {
    data: connections,
    isLoading: connectionsLoading,
    refetch,
  } = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      cursor,
      limit: 1000,
    },
    extraKeys: [location.search, projectId, 'databases', refresh],
  });

  const { mutateAsync: deleteConnections } =
    appConnectionsMutations.useBulkDeleteAppConnections(() => {
      refetch();
      setRefresh(refresh + 1);
    });

  const filteredData = useMemo(() => {
    if (!connections?.data) return undefined;
    const dbConnections = connections.data.filter((conn) =>
      DATABASE_PIECE_NAMES.includes(conn.pieceName),
    );
    return {
      data: dbConnections,
      next: null,
      previous: null,
    };
  }, [connections]);

  const userHasPermissionToWriteAppConnection = checkAccess(
    Permission.WRITE_APP_CONNECTION,
  );

  const columns: ColumnDef<
    RowDataWithActions<AppConnectionWithoutSensitiveData>,
    unknown
  >[] = [
    {
      accessorKey: 'pieceName',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Type')}
          icon={Database}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">
            <PieceIconWithPieceName pieceName={row.original.pieceName} />
          </div>
        );
      },
    },
    {
      accessorKey: 'displayName',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
      ),
      cell: ({ row }) => {
        return (
          <CopyTextTooltip
            title={t('External ID')}
            text={row.original.externalId || ''}
          >
            <div className="text-left truncate max-w-[120px] 2xl:max-w-[250px]">
              {row.original.displayName}
            </div>
          </CopyTextTooltip>
        );
      },
    },
    {
      accessorKey: 'status',
      size: 120,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Status')}
          icon={Activity}
        />
      ),
      cell: ({ row }) => {
        const status = row.original.status;
        const { variant, icon: Icon } =
          appConnectionUtils.getStatusIcon(status);
        return (
          <div className="text-left">
            <StatusIconWithText
              icon={Icon}
              text={formatUtils.convertEnumToHumanReadable(status)}
              variant={variant}
            />
          </div>
        );
      },
    },
    {
      accessorKey: 'updated',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Connected At')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">
            <FormattedDate date={new Date(row.original.updated)} />
          </div>
        );
      },
    },
    {
      id: 'actions',
      size: 160,
      cell: ({ row }) => {
        const isPlatformConnection =
          row.original.scope === AppConnectionScope.PLATFORM;
        const userHasPermissionToRename = isPlatformConnection
          ? userPlatformRole === PlatformRole.ADMIN
          : userHasPermissionToWriteAppConnection;
        return (
          <div className="flex items-center gap-2 justify-end">
            {row.original.scope === AppConnectionScope.PROJECT ? (
              <RenameConnectionDialog
                connectionId={row.original.id}
                currentName={row.original.displayName}
                onRename={() => refetch()}
                userHasPermissionToRename={userHasPermissionToRename}
              />
            ) : (
              <EditGlobalConnectionDialog
                connectionId={row.original.id}
                currentName={row.original.displayName}
                projectIds={row.original.projectIds}
                userHasPermissionToEdit={userHasPermissionToRename}
                onEdit={() => refetch()}
              />
            )}
            <ReconnectButtonDialog
              hasPermission={userHasPermissionToRename}
              connection={row.original}
              onConnectionCreated={() => refetch()}
            />
            <ConfirmationDeleteDialog
              title={t('Delete Connection')}
              message={t('Are you sure you want to delete this database connection?')}
              warning={
                <>
                  {t('Any flows or agents using this connection')}{' '}
                  <strong>{t('will break immediately')}</strong>.
                </>
              }
              mutationFn={async () => {
                await deleteConnections([row.original.id]);
              }}
              entityName={row.original.displayName}
            >
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive hover:text-destructive"
                disabled={!userHasPermissionToWriteAppConnection}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </ConfirmationDeleteDialog>
          </div>
        );
      },
    },
  ];

  const bulkActions: BulkAction<AppConnectionWithoutSensitiveData>[] = useMemo(
    () => [
      {
        render: () => {
          return (
            <div className="flex items-center gap-2">
              <PermissionNeededTooltip
                hasPermission={userHasPermissionToWriteAppConnection}
              >
                <NewConnectionDialog
                  isGlobalConnection={false}
                  filteredPieceNames={DATABASE_PIECE_NAMES}
                  onConnectionCreated={() => {
                    setRefresh(refresh + 1);
                    refetch();
                  }}
                >
                  <Button
                    variant="default"
                    disabled={!userHasPermissionToWriteAppConnection}
                  >
                    <Plus className="h-4 w-4" /> {t('Add Database')}
                  </Button>
                </NewConnectionDialog>
              </PermissionNeededTooltip>
            </div>
          );
        },
      },
    ],
    [userHasPermissionToWriteAppConnection, refresh],
  );

  return (
    <DataTable
      emptyStateTextTitle={t('No database connections found')}
      emptyStateTextDescription={t(
        'Add a database connection so your AI agents can query your databases.',
      )}
      emptyStateIcon={<Database className="size-14" />}
      columns={columns}
      page={filteredData}
      isLoading={connectionsLoading}
      bulkActions={bulkActions}
    />
  );
}

/* ─────────────────────── AI Integrations Tab ─────────────────────── */

/* ─────────────────────── OAuth Services Tab ─────────────────────── */

/**
 * Groups connections by providerSlug to show one card per OAuth provider.
 * Each card shows the provider name, status, connected pieces, and actions.
 */
function OAuthServicesTab() {
  const projectId = authenticationSession.getProjectId()!;
  const queryClient = useQueryClient();
  const [testingId, setTestingId] = useState<string | null>(null);

  const { data: connections, isLoading } = useQuery({
    queryKey: ['app-connections', projectId, 'oauth-services'],
    queryFn: () =>
      // Server caps `limit` at 100 per the typebox `maximum: 100`
      // validation on /v1/app-connections. Previously this asked for
      // 500 and got a 400 retry-loop, which (a) drowned the API logs
      // and (b) was the upstream cause of /use-for-piece dialogs
      // hanging on invalidateQueries refetches that never resolved.
      api.get<{ data: AppConnectionWithoutSensitiveData[] }>('/v1/app-connections', {
        projectId,
        limit: 100,
      }),
  });

  // Group connections by providerSlug
  const providerGroups = useMemo(() => {
    if (!connections?.data) return [];
    const OAUTH_TYPES = new Set(['PLATFORM_OAUTH2', 'OAUTH2', 'CLOUD_OAUTH2']);
    const groups = new Map<string, {
      providerSlug: string;
      displayName: string;
      connections: AppConnectionWithoutSensitiveData[];
      status: AppConnectionStatus;
    }>();

    for (const conn of connections.data) {
      const slug = conn.providerSlug;
      if (!slug) continue; // Skip connections without providerSlug (legacy)
      if (!OAUTH_TYPES.has(conn.type)) continue; // Only show OAuth connections

      if (!groups.has(slug)) {
        groups.set(slug, {
          providerSlug: slug,
          displayName: slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' '),
          connections: [],
          status: AppConnectionStatus.ACTIVE,
        });
      }
      const group = groups.get(slug)!;
      group.connections.push(conn);
      // If any connection has ERROR status, mark the group as ERROR
      if (conn.status === AppConnectionStatus.ERROR) {
        group.status = AppConnectionStatus.ERROR;
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [connections]);

  const handleTest = async (connectionId: string) => {
    setTestingId(connectionId);
    try {
      await api.post(`/v1/app-connections/${connectionId}/test`, {});
      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
    } catch {
      // handled silently
    }
    setTestingId(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  if (providerGroups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center px-2">
        <Globe className="size-12 text-muted-foreground mb-4" />
        <h3 className="text-lg font-medium">
          {t('No OAuth services connected')}
        </h3>
        <p className="text-muted-foreground text-sm mt-1 max-w-md">
          {t(
            'OAuth service connections are shared across all services that use the same provider. Connect once to Microsoft and use it for Outlook, OneDrive, OneNote, Teams, and more.',
          )}
        </p>
        <NewConnectionDialog
          isGlobalConnection={false}
          onConnectionCreated={() => queryClient.invalidateQueries({ queryKey: ['app-connections'] })}
        >
          <Button className="mt-4">
            <Plus className="size-4 mr-2" />
            {t('Connect a Service')}
          </Button>
        </NewConnectionDialog>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 px-2">
      <div className="flex items-center justify-end">
        <NewConnectionDialog
          isGlobalConnection={false}
          onConnectionCreated={() => queryClient.invalidateQueries({ queryKey: ['app-connections'] })}
        >
          <Button size="sm">
            <Plus className="size-4 mr-2" />
            {t('Connect Service')}
          </Button>
        </NewConnectionDialog>
      </div>

      <div className="flex items-center gap-3 rounded-lg border border-solid border-primary/20 bg-primary/5 p-3 text-sm">
        <Info className="size-4 text-primary shrink-0" />
        <span className="text-muted-foreground">
          {t(
            'OAuth service connections are shared across all services that use the same provider. One Microsoft connection works for Outlook, OneDrive, OneNote, and Teams.',
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {providerGroups.map((group) => (
          <div
            key={group.providerSlug}
            className="rounded-lg border border-solid p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-lg bg-muted flex items-center justify-center text-lg font-semibold">
                  {group.displayName.charAt(0)}
                </div>
                <div>
                  <h4 className="font-medium text-sm">{group.displayName}</h4>
                  <p className="text-xs text-muted-foreground">
                    {group.connections.length} {group.connections.length === 1 ? t('service') : t('services')}
                  </p>
                </div>
              </div>
              <Badge variant={group.status === AppConnectionStatus.ACTIVE ? 'default' : 'destructive'}>
                {group.status === AppConnectionStatus.ACTIVE ? (
                  <><CheckIcon className="size-3 mr-1" />{t('Active')}</>
                ) : (
                  t('Error')
                )}
              </Badge>
            </div>

            {/* List services using this provider */}
            <div className="flex flex-wrap gap-1.5">
              {group.connections.map((conn) => {
                // Show friendly display name, not internal identifiers
                const label = conn.displayName || conn.pieceName
                  .replace('@activepieces/piece-', '')
                  .replace('@flobyte/piece-', '')
                  .split('-')
                  .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
                  .join(' ');
                return (
                  <Badge key={conn.id} variant="outline" className="text-xs">
                    {label}
                  </Badge>
                );
              })}
            </div>

            {/* Actions — test the first connection as representative of the provider */}
            <div className="flex gap-2 mt-auto pt-2 border-t">
              {(() => {
                const conn = group.connections[0];
                return (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testingId === conn.id}
                  onClick={() => handleTest(conn.id)}
                >
                  {testingId === conn.id ? (
                    <LoadingSpinner className="size-3 mr-1" />
                  ) : (
                    <Activity className="size-3 mr-1" />
                  )}
                  {t('Test')}
                </Button>
                );
              })()}
            </div>
          </div>
        ))}
      </div>

      <AvailableProvidersSection
        connectedSlugs={new Set(providerGroups.map(g => g.providerSlug))}
        onConnected={() => queryClient.invalidateQueries({ queryKey: ['app-connections'] })}
      />
    </div>
  );
}

/**
 * Shows providers that have OAuth credentials configured but no user connections yet.
 * Users can click to start the OAuth flow directly.
 */
function AvailableProvidersSection({
  connectedSlugs,
  onConnected,
}: {
  connectedSlugs: Set<string>;
  onConnected: () => void;
}) {
  const projectId = authenticationSession.getProjectId()!;

  const { data: availableResponse } = useQuery({
    queryKey: ['integration-configs-available', projectId],
    queryFn: () =>
      api.get<{ data: Array<{
        providerSlug: string;
        displayName: string;
        authMode: string;
        logoUrl?: string;
        categories?: string[];
        activeConnections: number;
        configured: boolean;
      }> }>(`/v1/projects/${projectId}/integration-configs/available`),
    staleTime: 300000,
  });

  const unconnected = useMemo(() => {
    if (!availableResponse?.data) return [];
    return availableResponse.data.filter(p => !connectedSlugs.has(p.providerSlug));
  }, [availableResponse, connectedSlugs]);

  if (unconnected.length === 0) return null;

  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium text-muted-foreground mb-3">
        {t('Available Services')}
      </h3>
      <p className="text-xs text-muted-foreground mb-3">
        {t('These services have been configured by your admin. Click to connect.')}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
        {unconnected.map((provider) => (
          <AvailableProviderCard
            key={provider.providerSlug}
            provider={provider}
            onConnected={onConnected}
          />
        ))}
      </div>
    </div>
  );
}

function AvailableProviderCard({
  provider,
  onConnected,
}: {
  provider: { providerSlug: string; displayName: string; authMode: string; logoUrl?: string; categories?: string[] };
  onConnected: () => void;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);

  const authLabel = (() => {
    const mode = provider.authMode?.toUpperCase() ?? '';
    if (mode.includes('OAUTH')) return 'OAuth';
    if (mode.includes('API_KEY')) return 'API Key';
    if (mode.includes('BASIC')) return 'Credentials';
    return provider.categories?.slice(0, 2).join(', ') || mode;
  })();

  return (
    <>
      <button
        onClick={() => setDialogOpen(true)}
        className="flex items-center gap-3 p-3 rounded-lg border border-dashed border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/50 transition-colors text-left w-full"
      >
        <img
          src={provider.logoUrl ?? `/images/provider-logos/${provider.providerSlug}.svg`}
          alt={provider.displayName}
          className="size-8 rounded object-contain"
          onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none' }}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{provider.displayName}</p>
          <p className="text-xs text-muted-foreground">{authLabel}</p>
        </div>
        <Plus className="size-4 text-muted-foreground shrink-0" />
      </button>

      <ProviderConnectionDialog
        provider={provider}
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) onConnected();
        }}
      />
    </>
  );
}


export { AppConnectionsPage };
