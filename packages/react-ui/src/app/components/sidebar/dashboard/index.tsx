import {
  ApEdition,
  ApFlagId,
  Permission,
  TeamProjectsLimit,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Brain,
  BrainCircuit,
  Building2,
  ChevronRightIcon,
  CreditCard,
  Database,
  FileCheck,
  FileJson2,
  History,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  Moon,
  MousePointerClick,
  Network,
  Palette,
  Plug,
  Receipt,
  Gauge,
  Lightbulb,
  Repeat,
  Scale,
  Search,
  Server,
  Settings,
  Settings2,
  SlidersHorizontal,
  Shield,
  ShieldCheck,
  Sparkles,
  SquareDashedBottomCode,
  Users,
  Webhook,
  Workflow,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { McpSvg } from '@/assets/img/custom/mcp';
import { useEmbedding } from '@/components/embed-provider';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import {
  useAuthorization,
  useIsPlatformAdmin,
} from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/utils';

import {
  ApSidebareGroup,
  SidebarGeneralItemType,
  SidebarGroupType,
} from '../ap-sidebar-group';
import { ApSidebarItem, SidebarItemType } from '../ap-sidebar-item';
import { AppSidebarHeader } from '../sidebar-header';
import SidebarUsageLimits from '../sidebar-usage-limits';
import { SidebarUser } from '../sidebar-user';

export function ProjectDashboardSidebar() {
  const { embedState } = useEmbedding();
  const { state } = useSidebar();
  const { checkAccess } = useAuthorization();
  const { platform } = platformHooks.useCurrentPlatform();
  const isPlatformAdmin = useIsPlatformAdmin();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { data: isSuperAdmin } = flagsHooks.useFlag<boolean>(ApFlagId.IS_SUPER_ADMIN);
  const { data: flowCanvasEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.FLOW_CANVAS_ENABLED,
  );
  const isEmbedded = embedState.isEmbedded;

  // ── MEMORY ─────────────────────────────────────────────────
  // memory.thinkfleet.ai is a memory-only product. The unified
  // Dashboard replaces the old All Memories / Review Queue /
  // Analytics / Knowledge Graph / Predictions / Compliance tabs;
  // drill-down lives at /memory/subjects/:kind/:externalId.
  // Triggers (webhook + memory-channel alerts) live on the
  // separate Triggers page.
  //
  // /agent-memory (the tabbed AdminMemoryPage) is the primary
  // memory surface per user preference. The unified /memory
  // dashboard stays available for users who prefer it but is
  // not in the default nav.
  const canReadMemory = checkAccess(Permission.READ_MEMORY);
  const canManageMemoryPolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);

  const location = useLocation();
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});

  // Build a collapsible parent group. `open` defaults to the group's
  // isActive result (so the chevron matches the Collapsible's defaultOpen)
  // until the user toggles it, after which `groupOpen[key]` wins.
  const makeGroup = (
    key: string,
    label: string,
    icon: React.ComponentType<React.SVGProps<SVGSVGElement>>,
    items: SidebarItemType[],
  ): SidebarGroupType => {
    const routes = items.map((child) => child.to);
    const isActive = (pathname: string) =>
      routes.some((route) => pathname.startsWith(route));
    return {
      type: 'group',
      label,
      icon,
      items,
      isActive,
      open: groupOpen[key] ?? isActive(location.pathname),
      setOpen: (open: boolean) =>
        setGroupOpen((prev) => ({ ...prev, [key]: open })),
    };
  };

  const memoryItems: SidebarGeneralItemType[] = [
    // WORKSPACE zone — a brain is the primary object you build; memory is the
    // substrate it sits on. Brains lead, then the cross-brain memory substrate.
    {
      type: 'link',
      to: authenticationSession.appendProjectRoutePrefix('/brains'),
      label: t('Brains'),
      icon: Boxes,
      hasPermission: checkAccess(Permission.READ_BRAIN),
      show: true,
    },
    {
      type: 'link',
      to: '/marketplace',
      label: t('Marketplace'),
      icon: LayoutGrid,
      hasPermission: true,
      show: true,
    },
    // MEMORY SUBSTRATE zone — the cross-brain fabric (project-wide admin view).
    {
      type: 'link',
      to: authenticationSession.appendProjectRoutePrefix('/memory'),
      label: t('Dashboard'),
      icon: LayoutDashboard,
      hasPermission: canReadMemory,
      show: true,
    },
    makeGroup('memory', t('Memory'), Database, [
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/memories',
        ),
        label: t('Memories'),
        icon: Brain,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix('/agent-memory/graph'),
        label: t('Knowledge Graph'),
        icon: Network,
        hasPermission: canReadMemory,
        show: true,
      },
    ]),
    makeGroup('intelligence', t('Intelligence'), BrainCircuit, [
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/reasoning',
        ),
        label: t('Playbooks'),
        icon: BookOpen,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/predictions',
        ),
        label: t('Predictions'),
        icon: Sparkles,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/behavior',
        ),
        label: t('Behavior'),
        icon: Activity,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/outcome-loop',
        ),
        label: t('Outcome Loop'),
        icon: Repeat,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/calibration',
        ),
        label: t('Calibration'),
        icon: Gauge,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/ideas',
        ),
        label: t('Ideas'),
        icon: Lightbulb,
        hasPermission: canReadMemory,
        show: true,
      },
    ]),
    makeGroup('automation', t('Automation'), Workflow, [
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          routesThatRequireProjectId.flows,
        ),
        label: t('Flows'),
        icon: Workflow,
        hasPermission: canReadMemory,
        show: flowCanvasEnabled ?? false,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          routesThatRequireProjectId.connections,
        ),
        label: t('Connections'),
        icon: Plug,
        hasPermission: canReadMemory,
        show: flowCanvasEnabled ?? false,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          routesThatRequireProjectId.runs,
        ),
        label: t('Runs'),
        icon: History,
        hasPermission: canReadMemory,
        show: flowCanvasEnabled ?? false,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix('/triggers'),
        label: t('Triggers'),
        icon: Activity,
        hasPermission: canReadMemory,
        show: true,
      },
    ]),
    makeGroup('governance', t('Governance'), ShieldCheck, [
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix('/agent-memory/alerts'),
        label: t('Alerts'),
        icon: Bell,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/curation',
        ),
        label: t('Curation'),
        icon: Moon,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix('/agent-memory/review'),
        label: t('Approvals'),
        icon: AlertTriangle,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/events',
        ),
        label: t('Events'),
        icon: Activity,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/activity',
        ),
        label: t('Activity'),
        icon: BarChart3,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/precedence',
        ),
        label: t('Precedence'),
        icon: Scale,
        hasPermission: canManageMemoryPolicy,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix('/agent-memory/tuning'),
        label: t('Tuning'),
        icon: SlidersHorizontal,
        // Same gate as Precedence: writing retrieval weights is a policy change.
        // (The server independently gates PUT on the `memory.tuning` entitlement.)
        hasPermission: canManageMemoryPolicy,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/compliance',
        ),
        label: t('Compliance'),
        icon: ShieldCheck,
        hasPermission: canReadMemory,
        show: true,
      },
      {
        type: 'link',
        to: authenticationSession.appendProjectRoutePrefix(
          '/agent-memory/exports',
        ),
        label: t('Memory Exports'),
        icon: FileJson2,
        hasPermission: canReadMemory,
        show: true,
      },
    ]),
  ];

  // ── SYSTEM (collapsed) ─────────────────────────────────────
  // Integration + auth surfaces for SDK consumers of the memory API.
  // Setup + account surfaces for the memory product, collapsed by default.
  const systemItems: {
    to: string;
    label: string;
    icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
    hasPermission: boolean;
    show: boolean;
  }[] = [
    {
      to: authenticationSession.appendProjectRoutePrefix('/agent-memory/install'),
      label: t('Install / Connect'),
      icon: Plug,
      hasPermission: canReadMemory,
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/mcp'),
      label: t('MCP Hub'),
      icon: McpSvg as React.ComponentType<React.SVGProps<SVGSVGElement>>,
      hasPermission: checkAccess(Permission.READ_MCP),
      show: platform.plan.mcpEnabled,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/agent-memory/api-keys'),
      label: t('API Keys'),
      icon: KeyRound,
      hasPermission: checkAccess(Permission.READ_PROJECT),
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/agent-memory/oauth-clients'),
      label: t('OAuth Clients'),
      icon: KeyRound,
      // Platform-scoped registry: a client row is a callback allowlist, so
      // only platform owners see or manage it.
      hasPermission: isPlatformAdmin,
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/secrets'),
      label: t('Secrets'),
      icon: ShieldCheck,
      hasPermission: checkAccess(Permission.READ_SECRETS),
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/agent-memory/usage'),
      label: t('Usage & Billing'),
      icon: CreditCard,
      hasPermission: canReadMemory,
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/agent-memory/settings'),
      label: t('Settings'),
      icon: Settings,
      hasPermission: canReadMemory,
      show: true,
    },
  ];

  const platformAdminGroups = [
    {
      label: t('General'),
      items: [
        {
          to: '/platform/projects',
          label: t('Projects'),
          icon: LayoutGrid,
          locked: platform.plan.teamProjectsLimit === TeamProjectsLimit.NONE,
        },
        {
          to: '/platform/users',
          label: t('Users'),
          icon: Users,
        },
        {
          to: '/platform/setup/billing',
          label: t('Billing'),
          icon: Receipt,
          locked: edition === ApEdition.COMMUNITY,
        },
      ],
    },
    {
      label: t('Setup'),
      items: [
        {
          to: '/platform/setup/branding',
          label: t('Branding'),
          icon: Palette,
          locked: !platform.plan.customAppearanceEnabled,
        },
      ],
    },
    {
      label: t('Security'),
      items: [
        {
          to: '/platform/security/audit-logs',
          label: t('Audit Logs'),
          icon: SquareDashedBottomCode,
          locked: !platform.plan.auditLogEnabled,
        },
        {
          to: '/platform/security/sso',
          label: t('Single Sign On'),
          icon: LogIn,
          locked: !platform.plan.ssoEnabled,
        },
        {
          to: '/platform/security/project-roles',
          label: t('Project Roles'),
          icon: Settings2,
          locked: !platform.plan.projectRolesEnabled,
        },
        {
          to: '/platform/security/api-keys',
          label: t('API Keys'),
          icon: FileJson2,
          locked: !platform.plan.apiKeysEnabled,
        },
        {
          to: '/platform/security/compliance',
          label: t('GDPR Compliance'),
          icon: FileCheck,
          locked: !platform.plan.gdprComplianceEnabled,
        },
      ],
    },
    ...(isSuperAdmin
      ? [
          {
            label: t('Infrastructure'),
            items: [
              {
                to: '/platform/infrastructure/workers',
                label: t('Workers'),
                icon: Server,
              },
              {
                to: '/platform/infrastructure/triggers',
                label: t('Triggers'),
                icon: MousePointerClick,
              },
              {
                to: '/platform/infrastructure/event-destinations',
                label: t('Event Streaming'),
                icon: Webhook,
                locked: !platform.plan.eventStreamingEnabled,
              },
            ],
          },
          {
            label: t('System'),
            items: [
              {
                to: '/platform/plan-management',
                label: t('Plan Management'),
                icon: BookOpen,
              },
              {
                to: '/platform/license',
                label: t('Licenses'),
                icon: KeyRound,
              },
              {
                to: '/platform/super-admin/users',
                label: t('All Users'),
                icon: Users,
              },
              {
                to: '/platform/plan-management?tab=organizations',
                label: t('Organizations'),
                icon: Building2,
              },
            ],
          },
        ]
      : []),
  ];

  const visibleItems = (items: SidebarItemType[]) =>
    items.filter(
      (item) => item.show !== false && item.hasPermission !== false,
    );

  // A top-level link is visible per its own show/hasPermission; a group is
  // visible only if it has at least one visible child.
  const isGeneralItemVisible = (item: SidebarGeneralItemType): boolean =>
    item.type === 'group'
      ? visibleItems(item.items).length > 0
      : item.show !== false && item.hasPermission !== false;

  const visibleMemoryItems = memoryItems.filter(isGeneralItemVisible);

  const visibleConfigItems = <
    T extends { show: boolean; hasPermission: boolean },
  >(
    items: T[],
  ): T[] =>
    items.filter(
      (item) => item.show !== false && item.hasPermission !== false,
    );

  return (
    !embedState.hideSideNav && (
      <Sidebar collapsible="icon" className="max-h-[100vh]">
        <AppSidebarHeader />

        <SidebarContent className="overflow-x-hidden">
          {visibleMemoryItems.length > 0 && (
            <SidebarGroup>
              <SidebarMenu>
                {visibleMemoryItems.map((item) =>
                  item.type === 'group' ? (
                    <ApSidebareGroup
                      key={item.label}
                      {...item}
                      items={visibleItems(item.items)}
                    />
                  ) : (
                    <ApSidebarItem key={item.label} {...item} />
                  ),
                )}
              </SidebarMenu>
            </SidebarGroup>
          )}

          <SidebarSeparator />

          <ConfigurationCollapsible items={visibleConfigItems(systemItems)} />

          {isPlatformAdmin && !isEmbedded && (
            <>
              <SidebarSeparator />
              <PlatformAdminCollapsible groups={platformAdminGroups} />
            </>
          )}
        </SidebarContent>

        <SidebarFooter>
          {state === 'expanded' && <DelayedSidebarUsageLimits />}
          <div className="flex items-center gap-1 px-2">
            <div className="flex-1">
              <SidebarUser />
            </div>
          </div>
        </SidebarFooter>
      </Sidebar>
    )
  );
}

function PlatformAdminCollapsible({
  groups,
}: {
  groups: {
    label: string;
    items: {
      to: string;
      label: string;
      icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
      locked?: boolean;
    }[];
  }[];
}) {
  const location = useLocation();
  const isOnPlatformPage = location.pathname.startsWith('/platform');
  const [open, setOpen] = useState(isOnPlatformPage);

  return (
    <SidebarGroup>
      <SidebarMenu>
        <Collapsible
          open={open}
          onOpenChange={setOpen}
          defaultOpen={isOnPlatformPage}
          className="group/collapsible"
        >
          <SidebarMenuItem>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton className="px-2 py-5">
                <Shield className="size-4" />
                <span>{t('Platform Admin')}</span>
                <ChevronRightIcon
                  className={`${open ? 'rotate-90' : ''} ml-auto size-4 duration-150`}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <SidebarMenuSub>
                {groups.map((group) => (
                  <React.Fragment key={group.label}>
                    <SidebarGroupLabel className="text-xs text-muted-foreground/60 px-0 mt-1">
                      {group.label}
                    </SidebarGroupLabel>
                    {group.items.map((item) => (
                      <SidebarMenuSubItem key={item.label}>
                        <SidebarMenuButton asChild>
                          <ApSidebarItem
                            type="link"
                            to={item.to}
                            label={item.label}
                            icon={item.icon}
                            locked={item.locked}
                          />
                        </SidebarMenuButton>
                      </SidebarMenuSubItem>
                    ))}
                  </React.Fragment>
                ))}
              </SidebarMenuSub>
            </CollapsibleContent>
          </SidebarMenuItem>
        </Collapsible>
      </SidebarMenu>
    </SidebarGroup>
  );
}

function ConfigurationCollapsible({
  items,
}: {
  items: {
    to: string;
    label: string;
    icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  }[];
}) {
  const location = useLocation();
  const configPaths = [
    '/mcp',
    '/agent-memory/install',
    '/agent-memory/api-keys',
    '/agent-memory/usage',
    '/agent-memory/settings',
  ];
  const isOnConfigPage = configPaths.some((p) =>
    location.pathname.includes(p),
  );
  const [open, setOpen] = useState(isOnConfigPage);

  if (items.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarMenu>
        <Collapsible
          open={open}
          onOpenChange={setOpen}
          defaultOpen={isOnConfigPage}
          className="group/collapsible"
        >
          <SidebarMenuItem>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton className="px-2 py-5">
                <Settings2 className="size-4" />
                <span>{t('Settings')}</span>
                <ChevronRightIcon
                  className={`${open ? 'rotate-90' : ''} ml-auto size-4 duration-150`}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <SidebarMenuSub>
                {items.map((item) => (
                  <SidebarMenuSubItem key={item.label}>
                    <SidebarMenuButton asChild>
                      <ApSidebarItem
                        type="link"
                        to={item.to}
                        label={item.label}
                        icon={item.icon}
                      />
                    </SidebarMenuButton>
                  </SidebarMenuSubItem>
                ))}
              </SidebarMenuSub>
            </CollapsibleContent>
          </SidebarMenuItem>
        </Collapsible>
      </SidebarMenu>
    </SidebarGroup>
  );
}

function DelayedSidebarUsageLimits() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 250);
    return () => clearTimeout(timer);
  }, []);

  return show ? (
    <div>
      <SidebarUsageLimits />
    </div>
  ) : null;
}
