import { ApEdition, ApFlagId } from '@activepieces/shared';
import React from 'react';
import { Navigate } from 'react-router-dom';

import { useEmbedding } from '@/components/embed-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar-shadcn';
import { PurchaseExtraFlowsDialog } from '@/features/billing/components/active-flows-addon/purchase-active-flows-dialog';
const LocationProvider = ({ children }: { children: React.ReactNode }) => <>{children}</>;
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';

import { AllowOnlyLoggedInUserOnlyGuard } from './allow-logged-in-user-only-guard';
import { ProjectDashboardSidebar } from './sidebar/dashboard';

export function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const showPlatformAdminDashboard = useIsPlatformAdmin();
  const isEmbedded = useEmbedding().embedState.isEmbedded;

  return (
    <AllowOnlyLoggedInUserOnlyGuard>
      {showPlatformAdminDashboard ? (
        <LocationProvider>
          <SidebarProvider hoverMode={true}>
            {!isEmbedded && <ProjectDashboardSidebar />}
            <SidebarInset className="px-4 overflow-auto pb-4">
              {children}
            </SidebarInset>
          </SidebarProvider>
        </LocationProvider>
      ) : (
        <Navigate to="/" />
      )}
      {edition === ApEdition.CLOUD && <PurchaseExtraFlowsDialog />}
    </AllowOnlyLoggedInUserOnlyGuard>
  );
}
