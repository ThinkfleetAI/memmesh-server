import {
  isNil,
  PlatformRole,
  ProjectWithLimits,
  SeekPage,
  TeamProjectsLimit,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Building2,
  Check,
  ChevronsUpDown,
  Plus,
  Settings,
} from 'lucide-react';
import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { NewProjectDialog } from '@/app/routes/platform/projects/new-project-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
const LocationSelector = () => null;
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import {
  getProjectName,
  projectCollectionUtils,
} from '@/hooks/project-collection';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { platformApi } from '@/lib/platforms-api';
import { userHooks } from '@/hooks/user-hooks';

function SidebarLogoCollapsed() {
  const branding = flagsHooks.useWebsiteBranding();
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => navigate('/')}
      className="h-10! w-8! p-0! group-data-[collapsible=icon]:h-10! items-center justify-center"
    >
      <img
        src={branding.logos.logoIconUrl}
        alt={t('home')}
        className="h-5! w-5! shrink-0"
        draggable={false}
      />
    </Button>
  );
}

function ProjectDropdown() {
  const { project: currentProject } =
    projectCollectionUtils.useCurrentProject();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: currentUser } = userHooks.useCurrentUser();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const isAdmin =
    currentUser?.platformRole === PlatformRole.ADMIN ||
    currentUser?.platformRole === PlatformRole.OPERATOR;

  // Fetch projects directly from API
  const { data: fetchedProjects, refetch: refetchProjects } = useQuery({
    queryKey: ['dropdown-projects'],
    queryFn: async () => {
      const result = await api.get<SeekPage<ProjectWithLimits>>(
        '/v1/projects',
        { limit: 100 },
      );
      if (Array.isArray(result)) return result;
      if (result && typeof result === 'object' && 'data' in result) {
        return (result as SeekPage<ProjectWithLimits>).data;
      }
      return [];
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });

  // Organizations this identity belongs to — the same email can be in several
  // platforms. Fetched lazily when the dropdown opens so we can offer switching.
  const { data: myPlatforms } = useQuery({
    queryKey: ['my-platforms'],
    queryFn: () => platformApi.listMine(),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (open) {
      refetchProjects();
    }
  }, [open, refetchProjects]);

  const projects = fetchedProjects ?? [];
  const organizations = myPlatforms ?? [];

  const handleProjectSelect = useCallback(
    (projectId: string) => {
      projectCollectionUtils.setCurrentProject(projectId);
      navigate(`/projects/${projectId}/tasks`);
      setOpen(false);
    },
    [navigate],
  );

  const showNewProjectButton =
    platform.plan.teamProjectsLimit !== TeamProjectsLimit.NONE && isAdmin;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          className="flex items-center w-full h-10 px-2 rounded-md text-sm hover:bg-sidebar-accent transition-colors"
          type="button"
        >
          <span className="truncate font-medium flex-1 text-left">
            {isNil(currentProject)
              ? t('Select project')
              : getProjectName(currentProject)}
          </span>
          <ChevronsUpDown className="ml-auto size-3 shrink-0 opacity-50" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-[260px]"
        align="start"
        side="bottom"
        sideOffset={4}
      >
        {projects.map((project) => {
          const isActive = currentProject?.id === project.id;
          return (
            <DropdownMenuItem
              key={project.id}
              onClick={() => handleProjectSelect(project.id)}
              className="flex items-center gap-2 cursor-pointer"
            >
              {isActive ? (
                <Check className="size-4 shrink-0" />
              ) : (
                <div className="size-4 shrink-0" />
              )}
              <span className={`truncate ${isActive ? 'font-medium' : ''}`}>
                {getProjectName(project)}
              </span>
            </DropdownMenuItem>
          );
        })}
        {projects.length === 0 && (
          <DropdownMenuItem disabled>
            {t('No projects found')}
          </DropdownMenuItem>
        )}

        {/* Organizations — only shown when the identity belongs to more than
            one platform. Switching mints a token scoped to that org and reloads. */}
        {organizations.length > 1 && (
          <>
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              {t('Organizations')}
            </div>
            {organizations.map((org) => {
              const isCurrentOrg = org.id === platform.id;
              return (
                <DropdownMenuItem
                  key={org.id}
                  onClick={() => {
                    if (isCurrentOrg) return;
                    setOpen(false);
                    authenticationSession.switchToPlatform(org.id);
                  }}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  {isCurrentOrg ? (
                    <Check className="size-4 shrink-0" />
                  ) : (
                    <Building2 className="size-4 shrink-0 opacity-50" />
                  )}
                  <span
                    className={`truncate ${isCurrentOrg ? 'font-medium' : ''}`}
                  >
                    {org.name}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </>
        )}

        {isAdmin && (
          <>
            <DropdownMenuSeparator />
            {showNewProjectButton && (
              <NewProjectDialog
                onCreate={(project) => {
                  navigate(`/projects/${project.id}/tasks`);
                  setOpen(false);
                }}
              >
                <DropdownMenuItem
                  onSelect={(e) => e.preventDefault()}
                  className="cursor-pointer"
                >
                  <Plus className="size-4 mr-2" />
                  {t('New Project')}
                </DropdownMenuItem>
              </NewProjectDialog>
            )}
            <DropdownMenuItem
              onClick={() => {
                setOpen(false);
                navigate('/platform/projects?limit=10');
              }}
              className="cursor-pointer text-muted-foreground"
            >
              <Settings className="size-4 mr-2" />
              {t('Manage Projects')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarLogoFull() {
  const branding = flagsHooks.useWebsiteBranding();
  const navigate = useNavigate();

  return (
    <SidebarMenuButton
      onClick={() => navigate('/')}
      className="h-10! group-data-[collapsible=icon]:h-10! justify-center items-center"
    >
      <img
        src={branding.logos.fullLogoUrl}
        alt={t('home')}
        className="h-8 object-contain animate-in fade-in duration-100 delay-[100ms] fill-mode-backwards"
        draggable={false}
      />
    </SidebarMenuButton>
  );
}

export const AppSidebarHeader = () => {
  const { state } = useSidebar();

  return (
    <SidebarHeader>
      <SidebarMenu>
        <SidebarMenuItem>
          {state === 'collapsed' ? (
            <SidebarLogoCollapsed />
          ) : (
            <SidebarLogoFull />
          )}
        </SidebarMenuItem>
        {state !== 'collapsed' && (
          <>
            <SidebarMenuItem>
              <ProjectDropdown />
            </SidebarMenuItem>
            <SidebarMenuItem>
              <LocationSelector />
            </SidebarMenuItem>
          </>
        )}
      </SidebarMenu>
    </SidebarHeader>
  );
};
