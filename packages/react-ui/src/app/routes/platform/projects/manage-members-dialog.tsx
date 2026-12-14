import { ProjectWithLimits } from '@activepieces/shared';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Plus, Trash2, Users, UserPlus, Shield } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { api } from '@/lib/api';

type ProjectMemberWithUser = {
  id: string;
  userId: string;
  projectId: string;
  platformId: string;
  projectRoleId: string;
  created: string;
  user?: {
    email?: string;
    firstName?: string;
    lastName?: string;
    platformRole?: string;
  };
};

type ProjectRole = {
  id: string;
  name: string;
};

type ManageMembersDialogProps = {
  project: ProjectWithLimits;
  children: React.ReactNode;
};

export function ManageMembersDialog({
  project,
  children,
}: ManageMembersDialogProps) {
  const [open, setOpen] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState('Admin');
  const queryClient = useQueryClient();

  // Fetch project members via platform-level API
  const { data: members, isLoading: membersLoading } = useQuery({
    queryKey: ['project-members', project.id],
    queryFn: async () => {
      // Use platform admin endpoint to get members for any project
      const response = await api.get<{ data: ProjectMemberWithUser[] }>(
        `/v1/platform/projects/${project.id}/members`,
      );
      return response.data ?? response;
    },
    enabled: open,
  });

  // Fetch available roles
  const { data: roles } = useQuery({
    queryKey: ['project-roles'],
    queryFn: async () => {
      return api.get<{ data: ProjectRole[] }>('/v1/project-roles');
    },
    enabled: open,
  });

  const rolesList = Array.isArray(roles) ? roles : roles?.data ?? [];

  // Add member mutation
  const addMemberMutation = useMutation({
    mutationFn: async ({
      email,
      roleName,
    }: {
      email: string;
      roleName: string;
    }) => {
      return api.post(`/v1/platform/projects/${project.id}/members`, {
        email,
        projectRoleName: roleName,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['project-members', project.id],
      });
      setAddEmail('');
      toast.success(t('Member added to project'));
    },
    onError: () => {
      toast.error(t('Failed to add member'));
    },
  });

  // Remove member mutation
  const removeMemberMutation = useMutation({
    mutationFn: async (memberId: string) => {
      return api.delete(
        `/v1/platform/projects/${project.id}/members/${memberId}`,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['project-members', project.id],
      });
      toast.success(t('Member removed from project'));
    },
    onError: () => {
      toast.error(t('Failed to remove member'));
    },
  });

  const membersList = Array.isArray(members) ? members : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5" />
            {t('Manage Members')} — {project.displayName}
          </DialogTitle>
          <DialogDescription>
            {t('Add or remove users from this project and manage their roles.')}
          </DialogDescription>
        </DialogHeader>

        {/* Add member form */}
        <div className="flex gap-2 items-end border-b pb-4">
          <div className="flex-1 space-y-1.5">
            <Label>{t('Email')}</Label>
            <Input
              placeholder={t('user@example.com')}
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && addEmail.trim()) {
                  addMemberMutation.mutate({
                    email: addEmail.trim(),
                    roleName: addRole,
                  });
                }
              }}
            />
          </div>
          <div className="w-32 space-y-1.5">
            <Label>{t('Role')}</Label>
            <Select value={addRole} onValueChange={setAddRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rolesList.length > 0 ? (
                  rolesList.map((role: ProjectRole) => (
                    <SelectItem key={role.id} value={role.name}>
                      {role.name}
                    </SelectItem>
                  ))
                ) : (
                  <>
                    <SelectItem value="Admin">{t('Admin')}</SelectItem>
                    <SelectItem value="Editor">{t('Editor')}</SelectItem>
                    <SelectItem value="Viewer">{t('Viewer')}</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
          </div>
          <Button
            size="sm"
            className="h-9"
            disabled={
              !addEmail.trim() ||
              addMemberMutation.isPending
            }
            onClick={() => {
              if (addEmail.trim()) {
                addMemberMutation.mutate({
                  email: addEmail.trim(),
                  roleName: addRole,
                });
              }
            }}
          >
            <UserPlus className="size-4 mr-1" />
            {t('Add')}
          </Button>
        </div>

        {/* Members list */}
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {membersLoading ? (
            <>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </>
          ) : membersList.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Users className="size-8 mx-auto mb-2 opacity-50" />
              <p>{t('No members in this project')}</p>
              <p className="text-sm">
                {t('Add users above to give them access')}
              </p>
            </div>
          ) : (
            membersList.map((member: ProjectMemberWithUser) => (
              <div
                key={member.id}
                className="flex items-center justify-between p-3 rounded-lg border bg-card"
              >
                <div className="flex items-center gap-3">
                  <div className="size-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-medium">
                    {(
                      member.user?.firstName?.[0] ||
                      member.user?.email?.[0] ||
                      '?'
                    ).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-medium text-sm">
                      {member.user?.firstName && member.user?.lastName
                        ? `${member.user.firstName} ${member.user.lastName}`
                        : member.user?.email ?? member.userId}
                    </div>
                    {member.user?.email && (
                      <div className="text-xs text-muted-foreground">
                        {member.user.email}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {member.user?.platformRole === 'ADMIN' && (
                    <Badge variant="outline" className="text-xs">
                      <Shield className="size-3 mr-1" />
                      {t('Platform Admin')}
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-xs">
                    {member.projectRoleId}
                  </Badge>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="size-7 p-0 text-destructive hover:text-destructive"
                        disabled={removeMemberMutation.isPending}
                        onClick={() => removeMemberMutation.mutate(member.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('Remove from project')}</TooltipContent>
                  </Tooltip>
                </div>
              </div>
            ))
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
