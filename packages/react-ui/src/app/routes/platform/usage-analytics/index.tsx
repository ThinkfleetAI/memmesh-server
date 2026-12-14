import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  DollarSign,
  Activity,
  Users,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  MessageSquare,
} from 'lucide-react';
import { useState, useMemo } from 'react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import {
  usageAnalyticsApi,
  type UserUsageRow,
  type ProjectUsageRow,
  type UserConversationRow,
  type TrendingDataPoint,
} from '@/features/platform-admin/lib/usage-analytics-api';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTime(dateStr: string): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type DateRange = '7d' | '30d' | '90d' | 'all';

function getDateRange(range: DateRange): {
  startDate?: string;
  endDate?: string;
} {
  if (range === 'all') return {};
  const now = new Date();
  const start = new Date();
  switch (range) {
    case '7d':
      start.setDate(now.getDate() - 7);
      break;
    case '30d':
      start.setDate(now.getDate() - 30);
      break;
    case '90d':
      start.setDate(now.getDate() - 90);
      break;
  }
  return { startDate: start.toISOString(), endDate: now.toISOString() };
}

function getDaysFromRange(range: DateRange): number {
  switch (range) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case 'all':
      return 365;
  }
}

// --- Summary Cards ---

function SummaryCards({
  dateRange,
}: {
  dateRange: DateRange;
}) {
  const { startDate, endDate } = getDateRange(dateRange);
  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-summary', dateRange],
    queryFn: () => usageAnalyticsApi.getSummary({ startDate, endDate }),
  });

  const cards = [
    {
      title: t('Total Spend'),
      value: data ? formatCents(data.totalCostCents) : '-',
      icon: DollarSign,
    },
    {
      title: t('Total Requests'),
      value: data ? data.totalRequests.toLocaleString() : '-',
      icon: Activity,
    },
    {
      title: t('Active Users'),
      value: data ? data.activeUsers.toLocaleString() : '-',
      icon: Users,
    },
    {
      title: t('Active Projects'),
      value: data ? data.activeProjects.toLocaleString() : '-',
      icon: FolderOpen,
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <Card key={card.title}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {card.title}
            </CardTitle>
            <card.icon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold">{card.value}</div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// --- Category Breakdown ---

function CategoryBreakdown({
  dateRange,
}: {
  dateRange: DateRange;
}) {
  const { startDate, endDate } = getDateRange(dateRange);
  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-summary', dateRange],
    queryFn: () => usageAnalyticsApi.getSummary({ startDate, endDate }),
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Usage by Category')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  const breakdown = data?.categoryBreakdown ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Usage by Category')}</CardTitle>
      </CardHeader>
      <CardContent>
        {breakdown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('No usage data for this period')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Category')}</TableHead>
                <TableHead className="text-right">{t('Requests')}</TableHead>
                <TableHead className="text-right">{t('Cost')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {breakdown.map((row) => (
                <TableRow key={row.category}>
                  <TableCell className="font-medium capitalize">
                    {row.category.replace(/_/g, ' ')}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.totalRequests.toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCents(row.totalCostCents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

// --- Trending Table (daily usage) ---

function TrendingTable({ dateRange }: { dateRange: DateRange }) {
  const days = getDaysFromRange(dateRange);
  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-trending', days],
    queryFn: () => usageAnalyticsApi.getTrending({ days }),
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Daily Usage Trend')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
    );
  }

  const points: TrendingDataPoint[] = data?.data ?? [];

  // Simple visual bar chart using divs
  const maxCost = Math.max(...points.map((p) => p.totalCostCents), 1);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Daily Usage Trend')}</CardTitle>
      </CardHeader>
      <CardContent>
        {points.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('No usage data for this period')}
          </p>
        ) : (
          <div className="space-y-4">
            {/* Bar chart */}
            <div className="flex items-end gap-1 h-32">
              {points.map((point) => {
                const height = Math.max(
                  (point.totalCostCents / maxCost) * 100,
                  2,
                );
                return (
                  <div
                    key={point.date}
                    className="flex-1 min-w-0 group relative"
                  >
                    <div
                      className="bg-primary rounded-t-sm transition-all hover:bg-primary/80"
                      style={{ height: `${height}%` }}
                      title={`${formatDate(point.date)}: ${formatCents(point.totalCostCents)} (${point.totalRequests} requests)`}
                    />
                  </div>
                );
              })}
            </div>
            {/* Summary table below chart */}
            <div className="max-h-64 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('Date')}</TableHead>
                    <TableHead className="text-right">
                      {t('Requests')}
                    </TableHead>
                    <TableHead className="text-right">{t('Cost')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...points].reverse().map((point) => (
                    <TableRow key={point.date}>
                      <TableCell>{formatDate(point.date)}</TableCell>
                      <TableCell className="text-right">
                        {point.totalRequests.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCents(point.totalCostCents)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- User Conversations Panel ---

function UserConversationsPanel({ userId }: { userId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-user-conversations', userId],
    queryFn: () => usageAnalyticsApi.getUserConversations(userId),
    enabled: !!userId,
  });

  if (isLoading) {
    return (
      <div className="p-4">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const conversations: UserConversationRow[] = data?.data ?? [];

  if (conversations.length === 0) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {t('No conversations found for this user')}
      </div>
    );
  }

  return (
    <div className="p-2">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Conversation')}</TableHead>
            <TableHead>{t('Agent')}</TableHead>
            <TableHead className="text-right">{t('Requests')}</TableHead>
            <TableHead className="text-right">{t('Cost')}</TableHead>
            <TableHead>{t('Started')}</TableHead>
            <TableHead>{t('Last Message')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {conversations.map((conv) => (
            <TableRow key={conv.conversationId}>
              <TableCell className="font-mono text-xs">
                {conv.conversationId.slice(0, 12)}...
              </TableCell>
              <TableCell className="font-mono text-xs">
                {conv.chatbotId.slice(0, 12)}...
              </TableCell>
              <TableCell className="text-right">
                {conv.totalRequests.toLocaleString()}
              </TableCell>
              <TableCell className="text-right">
                {formatCents(conv.totalCostCents)}
              </TableCell>
              <TableCell>{formatDateTime(conv.startedAt)}</TableCell>
              <TableCell>{formatDateTime(conv.lastMessageAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// --- Per-User Table ---

function UserUsageTable({
  dateRange,
  projectFilter,
  searchQuery,
}: {
  dateRange: DateRange;
  projectFilter: string;
  searchQuery: string;
}) {
  const { startDate, endDate } = getDateRange(dateRange);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-by-user', dateRange, projectFilter],
    queryFn: () =>
      usageAnalyticsApi.getByUser({
        startDate,
        endDate,
        projectId: projectFilter || undefined,
        limit: 100,
      }),
  });

  const rows: UserUsageRow[] = useMemo(() => {
    const allRows = data?.data ?? [];
    if (!searchQuery) return allRows;
    const q = searchQuery.toLowerCase();
    return allRows.filter(
      (row) =>
        row.email.toLowerCase().includes(q) ||
        row.projectName.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  if (isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8" />
          <TableHead>{t('Email')}</TableHead>
          <TableHead>{t('Project')}</TableHead>
          <TableHead className="text-right">{t('Requests')}</TableHead>
          <TableHead className="text-right">{t('Cost')}</TableHead>
          <TableHead>{t('Last Active')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
              {t('No user usage data for this period')}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => {
            const isExpanded = expandedUserId === row.userId;
            return (
              <>
                <TableRow
                  key={`${row.userId}-${row.projectId}`}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() =>
                    setExpandedUserId(isExpanded ? null : row.userId)
                  }
                >
                  <TableCell className="w-8">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </TableCell>
                  <TableCell className="font-medium">{row.email}</TableCell>
                  <TableCell>{row.projectName}</TableCell>
                  <TableCell className="text-right">
                    {row.totalRequests.toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCents(row.totalCostCents)}
                  </TableCell>
                  <TableCell>{formatDateTime(row.lastActive)}</TableCell>
                </TableRow>
                {isExpanded && (
                  <TableRow key={`${row.userId}-conversations`}>
                    <TableCell colSpan={6} className="bg-muted/30 p-0">
                      <div className="border-l-2 border-primary/30 ml-4">
                        <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                          <MessageSquare className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium">
                            {t('Conversations')}
                          </span>
                        </div>
                        <UserConversationsPanel userId={row.userId} />
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}

// --- Per-Project Table ---

function ProjectUsageTable({ dateRange }: { dateRange: DateRange }) {
  const { startDate, endDate } = getDateRange(dateRange);

  const { data, isLoading } = useQuery({
    queryKey: ['usage-analytics-by-project', dateRange],
    queryFn: () => usageAnalyticsApi.getByProject({ startDate, endDate }),
  });

  const rows: ProjectUsageRow[] = data?.data ?? [];

  if (isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('Project')}</TableHead>
          <TableHead className="text-right">{t('Users')}</TableHead>
          <TableHead className="text-right">{t('Requests')}</TableHead>
          <TableHead className="text-right">{t('Cost')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
              {t('No project usage data for this period')}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => (
            <TableRow key={row.projectId}>
              <TableCell className="font-medium">{row.projectName}</TableCell>
              <TableCell className="text-right">
                {row.userCount.toLocaleString()}
              </TableCell>
              <TableCell className="text-right">
                {row.totalRequests.toLocaleString()}
              </TableCell>
              <TableCell className="text-right">
                {formatCents(row.totalCostCents)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

// --- Main Page ---

export default function UsageAnalyticsPage() {
  const [dateRange, setDateRange] = useState<DateRange>('30d');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('');

  // Fetch project list for filter dropdown
  const { startDate, endDate } = getDateRange(dateRange);
  const { data: projectData } = useQuery({
    queryKey: ['usage-analytics-by-project', dateRange],
    queryFn: () => usageAnalyticsApi.getByProject({ startDate, endDate }),
  });

  const projects = projectData?.data ?? [];

  return (
    <div className="flex flex-col w-full">
      <DashboardPageHeader
        title={t('Usage Analytics')}
        description={t(
          'Monitor AI agent usage, costs, and activity across your platform',
        )}
      >
        <Select
          value={dateRange}
          onValueChange={(v) => setDateRange(v as DateRange)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7d">{t('Last 7 days')}</SelectItem>
            <SelectItem value="30d">{t('Last 30 days')}</SelectItem>
            <SelectItem value="90d">{t('Last 90 days')}</SelectItem>
            <SelectItem value="all">{t('All time')}</SelectItem>
          </SelectContent>
        </Select>
      </DashboardPageHeader>

      <div className="flex flex-col gap-6 p-4">
        {/* Summary cards */}
        <SummaryCards dateRange={dateRange} />

        {/* Trend + category side by side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <TrendingTable dateRange={dateRange} />
          <CategoryBreakdown dateRange={dateRange} />
        </div>

        {/* Tabbed tables */}
        <Tabs defaultValue="users" className="w-full">
          <TabsList>
            <TabsTrigger value="users">{t('Per User')}</TabsTrigger>
            <TabsTrigger value="projects">{t('Per Project')}</TabsTrigger>
          </TabsList>

          <TabsContent value="users" className="space-y-4">
            <div className="flex items-center gap-3">
              <Input
                placeholder={t('Search by email or project...')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="max-w-sm"
              />
              <Select
                value={projectFilter === '' ? 'all' : projectFilter}
                onValueChange={(v) => setProjectFilter(v === 'all' ? '' : v)}
              >
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder={t('All projects')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('All projects')}</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.projectId} value={p.projectId}>
                      {p.projectName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Card>
              <CardContent className="p-0">
                <UserUsageTable
                  dateRange={dateRange}
                  projectFilter={projectFilter}
                  searchQuery={searchQuery}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="projects">
            <Card>
              <CardContent className="p-0">
                <ProjectUsageTable dateRange={dateRange} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
