import { WaitlistSignup, WaitlistSignupStatus } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CheckCircle,
  Clock,
  Mail,
  MoreHorizontal,
  Send,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { waitlistApi } from '@/lib/waitlist-api';

const statusConfig: Record<
  WaitlistSignupStatus,
  { label: string; variant: 'default' | 'outline' | 'accent' }
> = {
  [WaitlistSignupStatus.PENDING]: { label: 'Pending', variant: 'outline' },
  [WaitlistSignupStatus.INVITED]: { label: 'Invited', variant: 'default' },
  [WaitlistSignupStatus.JOINED]: { label: 'Joined', variant: 'accent' },
};

export default function WaitlistPage() {
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const {
    data: stats,
    isLoading: statsLoading,
  } = useQuery({
    queryKey: ['waitlist-stats'],
    queryFn: () => waitlistApi.stats(),
  });

  const {
    data: signups,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['waitlist', statusFilter],
    queryFn: () =>
      waitlistApi.list({
        status:
          statusFilter === 'all'
            ? undefined
            : (statusFilter as WaitlistSignupStatus),
        limit: 100,
      }),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: WaitlistSignupStatus;
    }) => waitlistApi.updateStatus(id, status),
    onSuccess: () => {
      refetch();
      toast.success(t('Status updated'));
    },
    onError: () => {
      toast.error(t('Failed to update status'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => waitlistApi.delete(id),
    onSuccess: () => {
      refetch();
      toast.success(t('Signup removed'));
    },
    onError: () => {
      toast.error(t('Failed to remove signup'));
    },
  });

  const handleInvite = (signup: WaitlistSignup) => {
    updateMutation.mutate({
      id: signup.id,
      status: WaitlistSignupStatus.INVITED,
    });
  };

  const handleMarkJoined = (signup: WaitlistSignup) => {
    updateMutation.mutate({
      id: signup.id,
      status: WaitlistSignupStatus.JOINED,
    });
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <DashboardPageHeader title={t('Waitlist')} />

      {/* Stats cards */}
      {!statsLoading && stats && (
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            icon={<Users className="size-4 text-muted-foreground" />}
            label="Total"
            value={stats.total}
          />
          <StatCard
            icon={<Clock className="size-4 text-yellow-500" />}
            label="Pending"
            value={stats.pending}
          />
          <StatCard
            icon={<Send className="size-4 text-blue-500" />}
            label="Invited"
            value={stats.invited}
          />
          <StatCard
            icon={<CheckCircle className="size-4 text-green-500" />}
            label="Joined"
            value={stats.joined}
          />
        </div>
      )}

      {/* Filter + table */}
      <div className="flex items-center justify-between">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All signups</SelectItem>
            <SelectItem value={WaitlistSignupStatus.PENDING}>
              Pending
            </SelectItem>
            <SelectItem value={WaitlistSignupStatus.INVITED}>
              Invited
            </SelectItem>
            <SelectItem value={WaitlistSignupStatus.JOINED}>Joined</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Signed up</TableHead>
              <TableHead>Invited at</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  Loading...
                </TableCell>
              </TableRow>
            ) : !signups?.data?.length ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-8 text-muted-foreground"
                >
                  <Mail className="size-8 mx-auto mb-2 opacity-50" />
                  No signups yet
                </TableCell>
              </TableRow>
            ) : (
              signups.data.map((signup) => (
                <TableRow key={signup.id}>
                  <TableCell className="font-medium">{signup.email}</TableCell>
                  <TableCell>
                    <Badge variant={statusConfig[signup.status].variant}>
                      {statusConfig[signup.status].label}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {signup.source}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {formatDate(signup.created)}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {signup.invitedAt ? formatDate(signup.invitedAt) : '-'}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {signup.status === WaitlistSignupStatus.PENDING && (
                          <DropdownMenuItem
                            onClick={() => handleInvite(signup)}
                          >
                            <Send className="size-4 mr-2" />
                            Send Invite
                          </DropdownMenuItem>
                        )}
                        {signup.status === WaitlistSignupStatus.INVITED && (
                          <DropdownMenuItem
                            onClick={() => handleMarkJoined(signup)}
                          >
                            <UserCheck className="size-4 mr-2" />
                            Mark as Joined
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => deleteMutation.mutate(signup.id)}
                          className="text-destructive"
                        >
                          <Trash2 className="size-4 mr-2" />
                          Remove
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
        {icon}
        {label}
      </div>
      <div className="text-2xl font-semibold">{value}</div>
    </div>
  );
}
