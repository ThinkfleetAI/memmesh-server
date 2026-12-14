import { FloByteAdminUserSummary } from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ArrowLeft,
  Users,
  FolderKanban,
  Database,
  Calendar,
  LogIn,
  Shield,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, RowDataWithActions } from '@/components/ui/data-table';
import { DataTableColumnHeader } from '@/components/ui/data-table/data-table-column-header';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  planDefinitionMutations,
  planDefinitionQueries,
} from '@/features/billing/lib/plan-definition-hooks';
import { formatUtils } from '@/lib/utils';

export function OrganizationDetailPage() {
  // Route is /platform/super-admin/organizations/:organizationId — the param is
  // named organizationId; alias it to platformId (it *is* the platform id) so the
  // rest of the component and the detail query resolve instead of fetching undefined.
  const { organizationId: platformId } = useParams<{ organizationId: string }>();
  const navigate = useNavigate();

  const { data: detail, isLoading } = planDefinitionQueries.usePlatformDetail(platformId!);
  const impersonateMutation = planDefinitionMutations.useImpersonate();

  const handleImpersonate = async (userId: string) => {
    const response = await impersonateMutation.mutateAsync(userId);
    const authResponse = JSON.stringify({
      token: response.token,
      projectId: response.projectId,
    });
    window.open(
      `/authenticate?response=${encodeURIComponent(authResponse)}`,
      '_blank',
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <LoadingSpinner />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">{t('Organization not found')}</p>
      </div>
    );
  }

  const userColumns: ColumnDef<RowDataWithActions<FloByteAdminUserSummary>>[] = [
    {
      accessorKey: 'email',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Email')} />
      ),
      cell: ({ row }) => (
        <div className="truncate max-w-[250px]">{row.original.email}</div>
      ),
    },
    {
      id: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} />
      ),
      cell: ({ row }) => {
        const name = [row.original.firstName, row.original.lastName]
          .filter(Boolean)
          .join(' ');
        return <div>{name || '-'}</div>;
      },
    },
    {
      accessorKey: 'platformRole',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Role')} />
      ),
      cell: ({ row }) => (
        <Badge variant="outline" className="text-[10px]">
          {row.original.platformRole}
        </Badge>
      ),
    },
    {
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Status')} />
      ),
      cell: ({ row }) => (
        <Badge
          variant={row.original.status === 'ACTIVE' ? 'outline' : 'destructive'}
          className="text-[10px]"
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      accessorKey: 'created',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Created')} />
      ),
      cell: ({ row }) => (
        <div className="text-xs text-muted-foreground">
          {formatUtils.formatDate(new Date(row.original.created))}
        </div>
      ),
    },
  ];

  const summaryCards = [
    { label: t('Users'), value: detail.userCount, icon: Users },
    { label: t('Projects'), value: detail.projectCount, icon: FolderKanban },
    { label: t('Memory Objects'), value: detail.memoryItemCount, icon: Database },
  ];

  return (
    <div className="flex-col w-full">
      <DashboardPageHeader
        title={detail.name}
        description={t('Organization Details')}
      >
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Shield className="h-4 w-4" />
            {t('Super Admin')}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/platform/plan-management')}
            className="flex items-center gap-1.5"
          >
            <ArrowLeft className="size-3.5" />
            {t('Back')}
          </Button>
        </div>
      </DashboardPageHeader>

      <div className="px-4">
        <Tabs defaultValue="overview">
          <TabsList className="mb-4">
            <TabsTrigger value="overview">{t('Overview')}</TabsTrigger>
            <TabsTrigger value="users">{t('Users')}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <div className="space-y-6">
              {/* Summary Cards */}
              <div className="grid grid-cols-3 gap-4">
                {summaryCards.map((card) => (
                  <Card key={card.label}>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium text-muted-foreground">
                        {card.label}
                      </CardTitle>
                      <card.icon className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">{card.value}</div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Plan & Info */}
              <div className="grid grid-cols-2 gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      {t('Plan')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-12">{t('Lago')}</span>
                      {detail.lagoPlan ? (
                        <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-medium text-primary">
                          {detail.lagoPlan}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">{t('No Lago plan')}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-12">{t('Billing')}</span>
                      {detail.plan ? (
                        <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-sm font-medium">
                          {detail.plan}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">{t('None')}</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      {t('Created')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span>{formatUtils.formatDate(new Date(detail.created))}</span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Projects Table */}
              {detail.projects.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">
                      {t('Projects')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <table className="w-full">
                      <thead className="border-b">
                        <tr className="text-xs text-muted-foreground">
                          <th className="text-left px-4 py-2 font-medium">{t('Name')}</th>
                          <th className="text-left px-4 py-2 font-medium">{t('Type')}</th>
                          <th className="text-left px-4 py-2 font-medium">{t('Memory Objects')}</th>
                          <th className="text-left px-4 py-2 font-medium">{t('Created')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {detail.projects.map((project) => (
                          <tr key={project.id} className="text-sm">
                            <td className="px-4 py-2 font-medium">{project.displayName}</td>
                            <td className="px-4 py-2">
                              <Badge variant="outline" className="text-[10px]">
                                {project.type}
                              </Badge>
                            </td>
                            <td className="px-4 py-2">{project.memoryItemCount}</td>
                            <td className="px-4 py-2 text-xs text-muted-foreground">
                              {formatUtils.formatDate(new Date(project.created))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          <TabsContent value="users">
            <DataTable
              emptyStateTextTitle={t('No users found')}
              emptyStateTextDescription={t('This organization has no users yet')}
              emptyStateIcon={<Users className="size-14" />}
              columns={userColumns}
              page={
                detail.users
                  ? { data: detail.users, next: null, previous: null }
                  : undefined
              }
              isLoading={false}
              actions={[
                (row) => (
                  <div className="flex items-end justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex items-center gap-1.5"
                      loading={impersonateMutation.isPending}
                      onClick={() => handleImpersonate(row.id)}
                    >
                      <LogIn className="size-3.5" />
                      {t('Impersonate')}
                    </Button>
                  </div>
                ),
              ]}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

OrganizationDetailPage.displayName = 'OrganizationDetailPage';
