import { ApFlagId, Permission } from '@activepieces/shared';
import {
  Navigate,
  RouterProvider,
  createBrowserRouter,
  createMemoryRouter,
} from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { EmbedPage } from '@/app/routes/embed';
import { ApiKeysPage } from '@/app/routes/platform/security/api-keys';
import { IpAllowlistPage } from '@/app/routes/platform/security/ip-allowlist';
import { MfaPage } from '@/app/routes/platform/security/mfa';
import { SigningKeysPage } from '@/app/routes/platform/security/signing-keys';
import { SSOPage } from '@/app/routes/platform/security/sso';
import AIProvidersPage from '@/app/routes/platform/setup/ai';
import { BrandingPage } from '@/app/routes/platform/setup/branding';
import { RedirectPage } from '@/app/routes/redirect';
import { useEmbedding } from '@/components/embed-provider';
import { VerifyEmail } from '@/features/authentication/components/verify-email';
import { Error } from '@/features/billing/components/error';
import { Success } from '@/features/billing/components/success';
import { AcceptInvitation } from '@/features/members/component/accept-invitation';
import { routesThatRequireProjectId } from '@/lib/utils';

import { PlatformLayout } from '../components/platform-layout';
import { ProjectDashboardLayout } from '../components/project-layout';
import NotFoundPage from '../routes/404-page';
import AuthenticatePage from '../routes/authenticate';
import { ChangePasswordPage } from '../routes/change-password';
import { ResetPasswordPage } from '../routes/forget-password';
import SetupChecklistPage from '../routes/setup-checklist';
import { SignInPage } from '../routes/sign-in';
import { SignUpPage } from '../routes/sign-up';
import { McpPage } from '../routes/mcp';
import { BrainsPage } from '../routes/brains';
import { BrainDetailPage } from '../routes/brains/brain';
import AdminMemoryPage from '../routes/admin-memory';
import MemoriesPage from '../routes/admin-memory/pages/memories';
import ReviewQueuePage from '../routes/admin-memory/pages/review';
import CurationPage from '../routes/admin-memory/pages/curation';
import MemoryEventsPage from '../routes/admin-memory/pages/events';
import MemoryExportsPage from '../routes/admin-memory/pages/exports';
import MemoryActivityPage from '../routes/admin-memory/pages/activity';
import MemoryGraphPage from '../routes/admin-memory/pages/graph';
import MemoryIntelligencePage from '../routes/admin-memory/pages/intelligence';
import MemoryTuningPage from '../routes/admin-memory/pages/tuning';
import MemoryReasoningPage from '../routes/admin-memory/pages/reasoning';
import MemoryPrecedencePage from '../routes/admin-memory/pages/precedence';
import MemoryProceduresPage from '../routes/admin-memory/pages/procedures';
import MemoryChecklistsPage from '../routes/admin-memory/pages/checklists';
import MemoryDecompositionsPage from '../routes/admin-memory/pages/decompositions';
import BrainCatalogPage from '../routes/admin-memory/pages/catalog';
import MeshKeysPage from '../routes/admin-memory/pages/mesh-keys';
import OAuthClientsPage from '../routes/admin-memory/pages/oauth-clients';
import SellBrainsPage from '../routes/admin-memory/pages/sell';
import BrainsPortalPage from '../routes/brains-portal';
import MemoryBehaviorPage from '../routes/admin-memory/pages/behavior';
import MemoryPredictionsPage from '../routes/admin-memory/pages/predictions';
import MemoryOutcomeLoopPage from '../routes/admin-memory/pages/outcome-loop';
import MemoryCalibrationPage from '../routes/admin-memory/pages/calibration';
import MemoryIdeasPage from '../routes/admin-memory/pages/ideas';
import MemoryAlertsPage from '../routes/admin-memory/pages/alerts';
import MemoryCompliancePage from '../routes/admin-memory/pages/compliance';
import MemoryInstallPage from '../routes/admin-memory/pages/install';
import MemoryApiKeysPage from '../routes/admin-memory/pages/api-keys';
import MemoryUsagePage from '../routes/admin-memory/pages/usage';
import MemorySettingsPage from '../routes/admin-memory/pages/settings';
import MemoryDashboardPage from '../routes/memory-dashboard';
import MyMemoryPage from '../routes/my-memory';
import SubjectDetailPage from '../routes/memory-dashboard/subject-detail';
import TriggersPage from '../routes/triggers';
import { FlowsPage } from '../routes/flows';
import { FlowBuilderPage } from '../routes/flows/id';
import FlowWizardPage from '../routes/flow-wizard';
import { RunsPage } from '../routes/runs';
import { FlowRunPage } from '../routes/runs/id';
import { BuilderLayout } from '../components/builder-layout';
import { AppConnectionsPage } from '../routes/connections';
import LicenseAdminPage from '../routes/platform/license';
import { LatticeBreakQueuePage } from '../routes/lattice-break-queue';
import { LatticeContactPage } from '../routes/lattice-contact';
import { LatticeSearchPage } from '../routes/lattice-search';
import ProjectApiKeysPage from '../routes/api-keys';
import SecretsPage from '../routes/secrets';
import { ProjectReleasesPage } from '../routes/project-release';
import ExtensionPrivacyPage from '../routes/privacy/extension';
import { SubscribePage } from '../routes/subscribe';
import SettingsBilling from '../routes/platform/billing';
import { PlanManagementPage } from '../routes/platform/plan-management';
import ProjectsPage from '../routes/platform/projects';
import AuditLogsPage from '../routes/platform/security/audit-logs';
import CompliancePage from '../routes/platform/security/compliance';
import { ProjectRolePage } from '../routes/platform/security/project-role';
import { ProjectRoleUsersTable } from '../routes/platform/security/project-role/project-role-users-table';
import UsersPage from '../routes/platform/users';
import UsageAnalyticsPage from '../routes/platform/usage-analytics';
import { AiAccountsPage } from '../routes/platform/ai-accounts';
import { SuperAdminUsersPage } from '../routes/platform/super-admin-users';
import { OrganizationDetailPage } from '../routes/platform/super-admin-organizations/detail';

import { DefaultRoute } from './default-route';
import { FlagRouteGuard } from './flag-route-guard';
import { RoutePermissionGuard } from './permission-guard';
import { SuperAdminGuard } from './super-admin-guard';
import {
  ProjectRouterWrapper,
  TokenCheckerWrapper,
} from './project-route-wrapper';

const routes = [
  { path: '/embed', element: <EmbedPage /> },
  { path: '/authenticate', element: <AuthenticatePage /> },
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/sign-up', element: <SignUpPage /> },
  { path: '/forget-password', element: <ResetPasswordPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  { path: '/verify-email', element: <VerifyEmail /> },
  { path: '/redirect', element: <RedirectPage /> },
  { path: '/invitation', element: <AcceptInvitation /> },
  // Public brain marketplace — deliberately outside every auth wrapper so a
  // logged-out visitor (or a crawler) can browse it. Lives at /marketplace so it
  // no longer collides (by name) with the project-scoped brain list at
  // /projects/:projectId/brains. Old /brains links redirect here.
  { path: '/marketplace', element: <BrainsPortalPage /> },
  { path: '/brains', element: <Navigate to="/marketplace" replace /> },
  { path: '/billing/success', element: <Success /> },
  { path: '/billing/error', element: <Error /> },
  { path: '/subscribe', element: <SubscribePage /> },
  { path: '/privacy/extension', element: <ExtensionPrivacyPage /> },

  // Project-scoped pages (memory product surface)
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.setupChecklist,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Setup"><SetupChecklistPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.mcp,
    element: (
      <ProjectDashboardLayout>
        <RoutePermissionGuard permission={Permission.READ_MCP}>
          <PageTitle title="MCP"><McpPage /></PageTitle>
        </RoutePermissionGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.brains,
    element: (
      <ProjectDashboardLayout>
        <RoutePermissionGuard permission={Permission.READ_BRAIN}>
          <PageTitle title="Brains"><BrainsPage /></PageTitle>
        </RoutePermissionGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleBrain,
    element: (
      <ProjectDashboardLayout>
        <RoutePermissionGuard permission={Permission.READ_BRAIN}>
          <PageTitle title="Brain"><BrainDetailPage /></PageTitle>
        </RoutePermissionGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemory,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><AdminMemoryPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryMemories,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoriesPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryReview,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><ReviewQueuePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryCuration,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><CurationPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryActivity,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryActivityPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryEvents,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryEventsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryExports,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryExportsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryGraph,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryGraphPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryIntelligence,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryIntelligencePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryTuning,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryTuningPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryPrecedence,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryPrecedencePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryReasoning,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryReasoningPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryProcedures,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryProceduresPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryChecklists,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryChecklistsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryDecompositions,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryDecompositionsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryCatalog,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><BrainCatalogPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryMeshKeys,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MeshKeysPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryOAuthClients,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><OAuthClientsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemorySell,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><SellBrainsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryBehavior,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryBehaviorPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryPredictions,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryPredictionsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryOutcomeLoop,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryOutcomeLoopPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryCalibration,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryCalibrationPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryIdeas,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryIdeasPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryAlerts,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryAlertsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryCompliance,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryCompliancePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryInstall,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryInstallPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryApiKeys,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryApiKeysPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemoryUsage,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryUsagePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.agentMemorySettings,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemorySettingsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.memoryDashboard,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Memory"><MemoryDashboardPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.myMemory,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="My memory"><MyMemoryPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.memorySubject,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Subject"><SubjectDetailPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.flows,
    element: (
      <ProjectDashboardLayout>
        <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
          <PageTitle title="Flows"><FlowsPage /></PageTitle>
        </FlagRouteGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleFlow,
    element: (
      <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
        <RoutePermissionGuard permission={Permission.READ_FLOW}>
          <PageTitle title="Builder">
            <BuilderLayout>
              <FlowBuilderPage />
            </BuilderLayout>
          </PageTitle>
        </RoutePermissionGuard>
      </FlagRouteGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.connections,
    element: (
      <ProjectDashboardLayout>
        <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
          <PageTitle title="Connections"><AppConnectionsPage /></PageTitle>
        </FlagRouteGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.flowWizard,
    element: (
      <ProjectDashboardLayout>
        <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
          <RoutePermissionGuard permission={Permission.WRITE_FLOW}>
            <PageTitle title="New flow — guided"><FlowWizardPage /></PageTitle>
          </RoutePermissionGuard>
        </FlagRouteGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.runs,
    element: (
      <ProjectDashboardLayout>
        <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
          <RoutePermissionGuard permission={Permission.READ_RUN}>
            <PageTitle title="Runs"><RunsPage /></PageTitle>
          </RoutePermissionGuard>
        </FlagRouteGuard>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleRun,
    element: (
      <FlagRouteGuard flag={ApFlagId.FLOW_CANVAS_ENABLED}>
        <RoutePermissionGuard permission={Permission.READ_RUN}>
          <PageTitle title="Flow Run">
            <BuilderLayout>
              <FlowRunPage />
            </BuilderLayout>
          </PageTitle>
        </RoutePermissionGuard>
      </FlagRouteGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.triggers,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Triggers"><TriggersPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.latticeSearch,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Lattice Search"><LatticeSearchPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.latticeBreakQueue,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Lattice Break Queue"><LatticeBreakQueuePage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.latticeContact,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Lattice Contact"><LatticeContactPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: '/projects/:projectId/api-keys',
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="API Keys"><ProjectApiKeysPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: '/projects/:projectId/secrets',
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Secrets"><SecretsPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.releases,
    element: (
      <ProjectDashboardLayout>
        <PageTitle title="Releases"><ProjectReleasesPage /></PageTitle>
      </ProjectDashboardLayout>
    ),
  }),

  // Platform admin pages
  { path: '/platform/projects', element: <PlatformLayout><PageTitle title="Projects"><ProjectsPage /></PageTitle></PlatformLayout> },
  { path: '/platform/users', element: <PlatformLayout><PageTitle title="Users"><UsersPage /></PageTitle></PlatformLayout> },
  { path: '/platform/license', element: <PlatformLayout><SuperAdminGuard><PageTitle title="Licenses"><LicenseAdminPage /></PageTitle></SuperAdminGuard></PlatformLayout> },
  { path: '/platform/ai-accounts', element: <PlatformLayout><PageTitle title="AI Accounts"><AiAccountsPage /></PageTitle></PlatformLayout> },
  { path: '/platform/usage-analytics', element: <PlatformLayout><PageTitle title="Usage"><UsageAnalyticsPage /></PageTitle></PlatformLayout> },
  { path: '/platform/billing', element: <PlatformLayout><PageTitle title="Billing"><SettingsBilling /></PageTitle></PlatformLayout> },
  { path: '/platform/setup/billing', element: <PlatformLayout><PageTitle title="Billing"><SettingsBilling /></PageTitle></PlatformLayout> },
  { path: '/platform/plan-management', element: <PlatformLayout><PageTitle title="Plan Management"><PlanManagementPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/api-keys', element: <PlatformLayout><PageTitle title="API Keys"><ApiKeysPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/ip-allowlist', element: <PlatformLayout><PageTitle title="IP Allowlist"><IpAllowlistPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/mfa', element: <PlatformLayout><PageTitle title="MFA"><MfaPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/signing-keys', element: <PlatformLayout><PageTitle title="Signing Keys"><SigningKeysPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/sso', element: <PlatformLayout><PageTitle title="SSO"><SSOPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/audit-logs', element: <PlatformLayout><PageTitle title="Audit Logs"><AuditLogsPage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/compliance', element: <PlatformLayout><PageTitle title="Compliance"><CompliancePage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/project-role/:projectRoleId', element: <PlatformLayout><PageTitle title="Project Role"><ProjectRolePage /></PageTitle></PlatformLayout> },
  { path: '/platform/security/project-role/:projectRoleId/users', element: <PlatformLayout><PageTitle title="Role Users"><ProjectRoleUsersTable /></PageTitle></PlatformLayout> },
  { path: '/platform/setup/ai', element: <PlatformLayout><PageTitle title="AI Providers"><AIProvidersPage /></PageTitle></PlatformLayout> },
  { path: '/platform/setup/branding', element: <PlatformLayout><PageTitle title="Branding"><BrandingPage /></PageTitle></PlatformLayout> },
  { path: '/platform/super-admin/users', element: <PlatformLayout><PageTitle title="Super Admin Users"><SuperAdminUsersPage /></PageTitle></PlatformLayout> },
  { path: '/platform/super-admin/organizations/:organizationId', element: <PlatformLayout><PageTitle title="Organization"><OrganizationDetailPage /></PageTitle></PlatformLayout> },

  // Settings shortcuts
  { path: '/settings', element: <Navigate to="/platform/projects" replace /> },

  // Project root + catch-all
  {
    path: '/projects/:projectId',
    element: (
      <TokenCheckerWrapper>
        <DefaultRoute />
      </TokenCheckerWrapper>
    ),
  },
  {
    path: '/*',
    element: (
      <PageTitle title="Redirect">
        <DefaultRoute />
      </PageTitle>
    ),
  },
  { path: '/404', element: <NotFoundPage /> },
];

export const memoryRouter = createMemoryRouter(routes);
const browserRouter = createBrowserRouter(routes);

const ApRouter = () => {
  const { embedState } = useEmbedding();
  const router = embedState.isEmbedded ? memoryRouter : browserRouter;
  return <RouterProvider router={router}></RouterProvider>;
};

export { ApRouter };
