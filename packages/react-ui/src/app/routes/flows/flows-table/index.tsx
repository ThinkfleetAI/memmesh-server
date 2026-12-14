import {
  FlowStatus,
  PopulatedFlow,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Bot, CheckIcon, Link2, Workflow } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { useEmbedding } from '@/components/embed-provider';
import { DataTable, CURSOR_QUERY_PARAM, DataTableFilters } from '@/components/ui/data-table';
import { LoadingSpinner } from '@/components/ui/spinner';
import { appConnectionsQueries } from '@/features/connections/lib/app-connections-hooks';
import { flowsApi } from '@/features/flows/lib/flows-api';
import { useFlowsBulkActions } from '@/features/flows/lib/use-flows-bulk-actions';
import {
  FolderFilterList,
  folderIdParamName,
} from '@/features/folders/component/folder-filter-list';
import { piecesHooks } from '@/features/pieces/lib/pieces-hooks';
import { ownerColumnHooks } from '@/hooks/owner-column-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { useNewWindow } from '@/lib/navigation-utils';
import { formatUtils } from '@/lib/utils';

import { flowsTableColumns } from './columns';

type FlowsTableProps = {
  refetch?: () => void;
};

export const FlowsTable = ({ refetch: parentRefetch }: FlowsTableProps) => {
  const { embedState } = useEmbedding();
  const openNewWindow = useNewWindow();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = authenticationSession.getProjectId()!;

  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const [selectedRows, setSelectedRows] = useState<Array<PopulatedFlow>>([]);
  const { pieces } = piecesHooks.usePieces({});
  const sentinelRef = useRef<HTMLDivElement>(null);

  const PAGE_SIZE = 30;

  const name = searchParams.get('name') || undefined;
  const status = searchParams.getAll('status') as FlowStatus[];
  const folderId = searchParams.get(folderIdParamName) ?? undefined;
  const connectionExternalId =
    searchParams.getAll('connectionExternalId') ?? undefined;
  const includeShadow = searchParams.get('includeShadow') === 'true';

  const {
    data: infiniteData,
    isLoading,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: [
      'flow-table',
      projectId,
      name,
      status,
      folderId,
      connectionExternalId,
      includeShadow,
      refresh,
    ],
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      return flowsApi.list({
        projectId,
        cursor: pageParam,
        limit: PAGE_SIZE,
        name,
        status,
        folderId,
        connectionExternalIds: connectionExternalId,
        includeShadow: includeShadow || undefined,
      });
    },
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
  });

  // Flatten all pages into a single SeekPage for the DataTable
  const data = useMemo(() => {
    if (!infiniteData) return undefined;
    const allFlows = infiniteData.pages.flatMap((page) => page.data);
    return {
      data: allFlows,
      next: infiniteData.pages[infiniteData.pages.length - 1]?.next ?? null,
      previous: null,
    };
  }, [infiniteData]);

  // IntersectionObserver to auto-load more when scrolling near the bottom
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Lazy-load connections — don't block the table, fetch in background
  const { data: connections } =
    appConnectionsQueries.useAppConnections({
      request: {
        projectId,
        limit: 10000,
      },
      extraKeys: [projectId, refresh],
    });

  const handleRefetch = () => {
    refetch();
    if (parentRefetch) {
      parentRefetch();
    }
  };

  const columns = ownerColumnHooks.useOwnerColumn<PopulatedFlow>(
    flowsTableColumns({
      refetch: handleRefetch,
      refresh,
      setRefresh,
    }),
    3,
  );

  const filters: DataTableFilters<
    keyof PopulatedFlow | 'connectionExternalId' | 'name'
  >[] = [
    {
      type: 'input',
      title: t('Flow name'),
      accessorKey: 'name',
      icon: CheckIcon,
    },
    {
      type: 'select',
      title: t('Status'),
      accessorKey: 'status',
      options: Object.values(FlowStatus).map((status) => {
        return {
          label: formatUtils.convertEnumToHumanReadable(status),
          value: status,
        };
      }),
      icon: CheckIcon,
    } as const,
    {
      type: 'select',
      title: t('Connection'),
      accessorKey: 'connectionExternalId',
      options: (connections?.data || []).map((connection) => {
        return {
          label: connection.displayName,
          value: connection.externalId,
          icon: pieces?.find((p) => p.name === connection.pieceName)?.logoUrl,
        };
      }),
      icon: Link2,
    } as const,
  ];

  const toggleShadow = useCallback(() => {
    setSearchParams(
      (prev) => {
        const newParams = new URLSearchParams(prev);
        newParams.delete(CURSOR_QUERY_PARAM);
        if (includeShadow) {
          newParams.delete('includeShadow');
        } else {
          newParams.set('includeShadow', 'true');
        }
        return newParams;
      },
      { replace: true },
    );
  }, [includeShadow, setSearchParams]);

  const shadowToggle = (
    <Button
      variant={includeShadow ? 'default' : 'outline'}
      size="sm"
      className="h-8 gap-1.5 text-xs"
      onClick={toggleShadow}
    >
      <Bot className="size-3.5" />
      {t('AI Generated')}
    </Button>
  );

  const bulkActions = useFlowsBulkActions({
    selectedRows,
    refresh,
    setSelectedRows,
    setRefresh,
    refetch: handleRefetch,
    folderId: searchParams.get(folderIdParamName) ?? UncategorizedFolderId,
  });

  return (
    <div className="flex flex-row gap-8">
      {!embedState.hideFolders && (
        <FolderFilterList key="folder-filter" refresh={refresh} />
      )}
      <div className="overflow-hidden w-full ">
        <DataTable
          emptyStateTextTitle={t('No flows found')}
          emptyStateTextDescription={t('Create a workflow to start automating')}
          emptyStateIcon={<Workflow className="size-14" />}
          columns={columns}
          page={data}
          isLoading={isLoading}
          hidePagination={true}
          filters={filters}
          customFilters={[shadowToggle]}
          selectColumn={true}
          onSelectedRowsChange={setSelectedRows}
          bulkActions={bulkActions}
          onRowClick={(row, newWindow) => {
            if (newWindow) {
              openNewWindow(
                authenticationSession.appendProjectRoutePrefix(
                  `/flows/${row.id}`,
                ),
              );
            } else {
              navigate(
                authenticationSession.appendProjectRoutePrefix(
                  `/flows/${row.id}`,
                ),
              );
            }
          }}
        />
        <div ref={sentinelRef} className="h-1" />
        {isFetchingNextPage && (
          <div className="flex justify-center py-4">
            <LoadingSpinner className="size-6" />
          </div>
        )}
      </div>
    </div>
  );
};
