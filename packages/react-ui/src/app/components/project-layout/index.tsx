import { ApEdition, ApFlagId, isNil } from '@activepieces/shared';
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/embed-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar-shadcn';
import { PurchaseExtraFlowsDialog } from '@/features/billing/components/active-flows-addon/purchase-active-flows-dialog';
import { flagsHooks } from '@/hooks/flags-hooks';
import { projectHooks } from '@/hooks/project-collection';

// LocationProvider + CopilotDock were stripped with their feature dirs.
const LocationProvider = ({ children }: { children: React.ReactNode }) => <>{children}</>;
const CopilotDock = () => null;

import { authenticationSession } from '../../../lib/authentication-session';
import { ProjectDashboardSidebar } from '../sidebar/dashboard';

import { ProjectDashboardPageHeader } from './project-dashboard-page-header';

const ProjectChangedRedirector = ({
  currentProjectId,
  children,
}: {
  currentProjectId: string;
  children: React.ReactNode;
}) => {
  projectHooks.useReloadPageIfProjectIdChanged(currentProjectId);
  return children;
};

export function ProjectDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const currentProjectId = authenticationSession.getProjectId();
  const location = useLocation();
  const isPlatformPage = location.pathname.includes('/platform/');
  const isEmbedded = useEmbedding().embedState.isEmbedded;
  if (isNil(currentProjectId) || currentProjectId === '') {
    return <Navigate to="/sign-in" replace />;
  }

  return (
    <ProjectChangedRedirector currentProjectId={currentProjectId}>
      <LocationProvider>
        <SidebarProvider hoverMode={true}>
          {!isEmbedded && <ProjectDashboardSidebar />}
          <SidebarInset className={`relative overflow-auto gap-4 app-hero-gradient`}>
            <div className="flex flex-col">
              {!isPlatformPage && !isEmbedded && (
                <ProjectDashboardPageHeader />
              )}
              <div className="px-4"> {children} </div>
            </div>
          </SidebarInset>
        </SidebarProvider>

        {edition === ApEdition.CLOUD && <PurchaseExtraFlowsDialog />}
        {!isEmbedded && <CopilotDock />}
      </LocationProvider>
    </ProjectChangedRedirector>
  );
}
