import { UserWithMetaInformation, PlatformRole, UserStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { Users, Search, Shield, Building2 } from 'lucide-react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/spinner';
import { planDefinitionApi, PlatformSummary } from '@/features/billing/lib/plan-definition-api';
import { formatUtils } from '@/lib/utils';

export function SuperAdminUsersPage() {
  const [searchQuery, setSearchQuery] = useState('');

  const { data: usersPage, isLoading: usersLoading } = useQuery({
    queryKey: ['super-admin-users'],
    queryFn: () => planDefinitionApi.listAllUsers(undefined, 200),
  });

  const { data: platforms } = useQuery({
    queryKey: ['super-admin-platforms'],
    queryFn: () => planDefinitionApi.listPlatforms(),
  });

  const platformMap = new Map<string, PlatformSummary>(
    (platforms ?? []).map((p) => [p.id, p]),
  );

  const users = usersPage?.data ?? [];
  const filtered = searchQuery.trim()
    ? users.filter(
        (u) =>
          u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (u.firstName ?? '')
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) ||
          (u.lastName ?? '')
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) ||
          (u.platformId &&
            platformMap
              .get(u.platformId)
              ?.name.toLowerCase()
              .includes(searchQuery.toLowerCase())),
      )
    : users;

  if (usersLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <DashboardPageHeader title={t('All Users')}>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Shield className="h-4 w-4" />
          {t('Super Admin')}
        </div>
      </DashboardPageHeader>

      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Search + Stats */}
        <div className="flex items-center justify-between px-6 py-3 border-b">
          <div className="relative w-80">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('Search by name, email, or organization...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Users className="h-4 w-4" />
              {users.length} {t('users')}
            </span>
            <span className="flex items-center gap-1.5">
              <Building2 className="h-4 w-4" />
              {platformMap.size} {t('organizations')}
            </span>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-background border-b">
              <tr className="text-xs text-muted-foreground">
                <th className="text-left px-6 py-3 font-medium">
                  {t('User')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Email')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Organization')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Plan')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Role')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Status')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Created')}
                </th>
                <th className="text-left px-4 py-3 font-medium">
                  {t('Last Active')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  platform={
                    user.platformId
                      ? platformMap.get(user.platformId)
                      : undefined
                  }
                />
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="text-center py-12 text-muted-foreground"
                  >
                    {searchQuery
                      ? t('No users match your search.')
                      : t('No users found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function UserRow({
  user,
  platform,
}: {
  user: UserWithMetaInformation;
  platform?: PlatformSummary;
}) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');

  return (
    <tr className="hover:bg-accent/50 transition-colors text-sm">
      <td className="px-6 py-3">
        <div className="flex items-center gap-3">
          {user.imageUrl ? (
            <img
              src={user.imageUrl}
              alt=""
              className="h-8 w-8 rounded-full object-cover"
            />
          ) : (
            <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
              {(user.firstName?.[0] ?? user.email[0]).toUpperCase()}
            </div>
          )}
          <span className="font-medium truncate max-w-[180px]">
            {fullName || user.email.split('@')[0]}
          </span>
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground truncate max-w-[200px]">
        {user.email}
      </td>
      <td className="px-4 py-3">
        {platform ? (
          <span className="text-muted-foreground">{platform.name}</span>
        ) : (
          <span className="text-muted-foreground/50 italic">
            {t('No org')}
          </span>
        )}
      </td>
      <td className="px-4 py-3">
        {platform?.plan ? (
          <Badge variant="outline" className="text-[10px]">
            {platform.plan}
          </Badge>
        ) : (
          <span className="text-muted-foreground/50">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <RoleBadge role={user.platformRole} />
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={user.status} />
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground">
        {formatUtils.formatDate(new Date(user.created))}
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground">
        {user.lastActiveDate
          ? formatUtils.formatDateToAgo(new Date(user.lastActiveDate))
          : '—'}
      </td>
    </tr>
  );
}

function RoleBadge({ role }: { role: PlatformRole }) {
  const variants: Record<
    PlatformRole,
    { variant: 'default' | 'accent' | 'outline'; label: string }
  > = {
    [PlatformRole.ADMIN]: { variant: 'default', label: 'Admin' },
    [PlatformRole.MEMBER]: { variant: 'outline', label: 'Member' },
    [PlatformRole.OPERATOR]: { variant: 'accent', label: 'Operator' },
  };
  const { variant, label } = variants[role] ?? {
    variant: 'outline' as const,
    label: role,
  };
  return (
    <Badge variant={variant} className="text-[10px]">
      {label}
    </Badge>
  );
}

function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <Badge
      variant={status === UserStatus.ACTIVE ? 'outline' : 'destructive'}
      className="text-[10px]"
    >
      {status === UserStatus.ACTIVE ? t('Active') : t('Inactive')}
    </Badge>
  );
}
