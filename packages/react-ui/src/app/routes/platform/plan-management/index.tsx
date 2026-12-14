import { FloBytePlanDefinition, FloByteAdminPlatformSummary } from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Plus,
  Trash,
  Pencil,
  LayoutList,
  Check,
  X,
  Tag,
  CreditCard,
  Building2,
  BookOpen,
  Eye,
  Users,
  FolderKanban,
  Calendar,
  Database,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { ConfirmationDeleteDialog } from '@/components/delete-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable, RowDataWithActions } from '@/components/ui/data-table';
import { DataTableColumnHeader } from '@/components/ui/data-table/data-table-column-header';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MarketplaceSettingsTab } from '@/features/billing/components/marketplace-settings-tab';
import {
  planDefinitionMutations,
  planDefinitionQueries,
} from '@/features/billing/lib/plan-definition-hooks';
import { PlatformSummary } from '@/features/billing/lib/plan-definition-api';
import { formatUtils } from '@/lib/utils';

const FEATURE_FLAGS: { key: keyof FloBytePlanDefinition; label: string }[] = [
  { key: 'knowledgeBaseEnabled', label: t('Knowledge Base') },
  { key: 'mcpEnabled', label: t('MCP Server') },
  { key: 'agentsEnabled', label: t('AI Agents') },
  { key: 'chatbotsEnabled', label: t('Chatbots') },
  { key: 'analyticsEnabled', label: t('Analytics') },
  { key: 'auditLogEnabled', label: t('Audit Logs') },
  { key: 'embeddingEnabled', label: t('Embedding') },
  { key: 'globalConnectionsEnabled', label: t('Global Connections') },
  { key: 'managePiecesEnabled', label: t('Manage Integrations') },
  { key: 'manageTemplatesEnabled', label: t('Manage Templates') },
  { key: 'customAppearanceEnabled', label: t('Custom Appearance') },
  { key: 'customDomainsEnabled', label: t('Custom Domains') },
  { key: 'projectRolesEnabled', label: t('Project Roles') },
  { key: 'apiKeysEnabled', label: t('API Keys') },
  { key: 'ssoEnabled', label: t('SSO') },
  { key: 'customRolesEnabled', label: t('Custom Roles') },
  { key: 'eventStreamingEnabled', label: t('Event Streaming') },
  { key: 'environmentsEnabled', label: t('Environments') },
  { key: 'tablesEnabled', label: t('Tables') },
  { key: 'forgeEnabled', label: t('Sandboxes') },
  { key: 'managedOAuthEnabled', label: t('Managed OAuth') },
  { key: 'showPoweredBy', label: t('Show Powered By') },
  { key: 'mfaEnabled', label: t('Multi-Factor Auth') },
  { key: 'ipAllowlistEnabled', label: t('IP Allowlist') },
  { key: 'gdprComplianceEnabled', label: t('GDPR Compliance') },
];

type PlanFormValues = {
  name: string;
  description: string;
  stripeMonthlyPriceId: string;
  stripeYearlyPriceId: string;
  activeFlowsLimit: string;
  projectsLimit: string;
  includedAiCredits: string;
  includedWebSearches: string;
  teamProjectsLimit: string;
  agentsLimit: string;
  chatbotsLimit: string;
  knowledgeBaseDocumentsLimit: string;
  scheduledTasksLimit: string;
  channelsLimit: string;
  mcpToolsLimit: string;
  usersLimit: string;
  forgeSandboxesLimit: string;
  includedSandboxHours: string;
  // Org chart safety limits — added 2026-04 after the 1759-position runaway.
  // Empty string means "use the hardcoded default" (5/200/8/30).
  orgChartMaxDepth: string;
  orgChartMaxPositionsPerProject: string;
  orgChartMaxDirectReportsPerManager: string;
  orgChartMaxLayerWidth: string;
  sortOrder: string;
  isActive: boolean;
  isDefault: boolean;
  knowledgeBaseEnabled: boolean;
  mcpEnabled: boolean;
  agentsEnabled: boolean;
  chatbotsEnabled: boolean;
  analyticsEnabled: boolean;
  auditLogEnabled: boolean;
  embeddingEnabled: boolean;
  globalConnectionsEnabled: boolean;
  managePiecesEnabled: boolean;
  manageTemplatesEnabled: boolean;
  customAppearanceEnabled: boolean;
  customDomainsEnabled: boolean;
  projectRolesEnabled: boolean;
  apiKeysEnabled: boolean;
  ssoEnabled: boolean;
  customRolesEnabled: boolean;
  eventStreamingEnabled: boolean;
  environmentsEnabled: boolean;
  tablesEnabled: boolean;
  forgeEnabled: boolean;
  managedOAuthEnabled: boolean;
  showPoweredBy: boolean;
  mfaEnabled: boolean;
  ipAllowlistEnabled: boolean;
  gdprComplianceEnabled: boolean;
  trialDays: string;
  contactUsForPricing: boolean;
  monthlyPrice: string;
  yearlyPrice: string;
  featuresDescription: string;
};

const defaultFormValues: PlanFormValues = {
  name: '',
  description: '',
  stripeMonthlyPriceId: '',
  stripeYearlyPriceId: '',
  activeFlowsLimit: '',
  projectsLimit: '',
  includedAiCredits: '0',
  includedWebSearches: '50',
  teamProjectsLimit: 'NONE',
  agentsLimit: '',
  chatbotsLimit: '',
  knowledgeBaseDocumentsLimit: '',
  scheduledTasksLimit: '',
  channelsLimit: '',
  mcpToolsLimit: '',
  usersLimit: '',
  forgeSandboxesLimit: '',
  includedSandboxHours: '0',
  orgChartMaxDepth: '',
  orgChartMaxPositionsPerProject: '',
  orgChartMaxDirectReportsPerManager: '',
  orgChartMaxLayerWidth: '',
  sortOrder: '0',
  isActive: true,
  isDefault: false,
  knowledgeBaseEnabled: false,
  mcpEnabled: false,
  agentsEnabled: false,
  chatbotsEnabled: false,
  analyticsEnabled: false,
  auditLogEnabled: false,
  embeddingEnabled: false,
  globalConnectionsEnabled: false,
  managePiecesEnabled: false,
  manageTemplatesEnabled: false,
  customAppearanceEnabled: false,
  customDomainsEnabled: false,
  projectRolesEnabled: false,
  apiKeysEnabled: false,
  ssoEnabled: false,
  customRolesEnabled: false,
  eventStreamingEnabled: false,
  environmentsEnabled: false,
  tablesEnabled: true,
  forgeEnabled: false,
  managedOAuthEnabled: false,
  showPoweredBy: true,
  mfaEnabled: false,
  ipAllowlistEnabled: false,
  gdprComplianceEnabled: false,
  trialDays: '0',
  contactUsForPricing: false,
  monthlyPrice: '',
  yearlyPrice: '',
  featuresDescription: '',
};

function planToFormValues(plan: FloBytePlanDefinition): PlanFormValues {
  return {
    name: plan.name,
    description: plan.description ?? '',
    stripeMonthlyPriceId: plan.stripeMonthlyPriceId ?? '',
    stripeYearlyPriceId: plan.stripeYearlyPriceId ?? '',
    activeFlowsLimit: plan.activeFlowsLimit != null ? String(plan.activeFlowsLimit) : '',
    projectsLimit: plan.projectsLimit != null ? String(plan.projectsLimit) : '',
    includedAiCredits: String(plan.includedAiCredits),
    includedWebSearches: String(plan.includedWebSearches),
    teamProjectsLimit: plan.teamProjectsLimit,
    agentsLimit: plan.agentsLimit != null ? String(plan.agentsLimit) : '',
    chatbotsLimit: plan.chatbotsLimit != null ? String(plan.chatbotsLimit) : '',
    knowledgeBaseDocumentsLimit: plan.knowledgeBaseDocumentsLimit != null ? String(plan.knowledgeBaseDocumentsLimit) : '',
    scheduledTasksLimit: plan.scheduledTasksLimit != null ? String(plan.scheduledTasksLimit) : '',
    channelsLimit: plan.channelsLimit != null ? String(plan.channelsLimit) : '',
    mcpToolsLimit: plan.mcpToolsLimit != null ? String(plan.mcpToolsLimit) : '',
    usersLimit: plan.usersLimit != null ? String(plan.usersLimit) : '',
    forgeSandboxesLimit: plan.forgeSandboxesLimit != null ? String(plan.forgeSandboxesLimit) : '',
    includedSandboxHours: String(plan.includedSandboxHours ?? 0),
    orgChartMaxDepth: plan.orgChartMaxDepth != null ? String(plan.orgChartMaxDepth) : '',
    orgChartMaxPositionsPerProject: plan.orgChartMaxPositionsPerProject != null ? String(plan.orgChartMaxPositionsPerProject) : '',
    orgChartMaxDirectReportsPerManager: plan.orgChartMaxDirectReportsPerManager != null ? String(plan.orgChartMaxDirectReportsPerManager) : '',
    orgChartMaxLayerWidth: plan.orgChartMaxLayerWidth != null ? String(plan.orgChartMaxLayerWidth) : '',
    sortOrder: String(plan.sortOrder),
    isActive: plan.isActive,
    isDefault: plan.isDefault,
    knowledgeBaseEnabled: plan.knowledgeBaseEnabled,
    mcpEnabled: plan.mcpEnabled,
    agentsEnabled: plan.agentsEnabled,
    chatbotsEnabled: plan.chatbotsEnabled,
    analyticsEnabled: plan.analyticsEnabled,
    auditLogEnabled: plan.auditLogEnabled,
    embeddingEnabled: plan.embeddingEnabled,
    globalConnectionsEnabled: plan.globalConnectionsEnabled,
    managePiecesEnabled: plan.managePiecesEnabled,
    manageTemplatesEnabled: plan.manageTemplatesEnabled,
    customAppearanceEnabled: plan.customAppearanceEnabled,
    customDomainsEnabled: plan.customDomainsEnabled,
    projectRolesEnabled: plan.projectRolesEnabled,
    apiKeysEnabled: plan.apiKeysEnabled,
    ssoEnabled: plan.ssoEnabled,
    customRolesEnabled: plan.customRolesEnabled,
    eventStreamingEnabled: plan.eventStreamingEnabled,
    environmentsEnabled: plan.environmentsEnabled,
    tablesEnabled: plan.tablesEnabled,
    forgeEnabled: plan.forgeEnabled,
    managedOAuthEnabled: plan.managedOAuthEnabled ?? false,
    showPoweredBy: plan.showPoweredBy,
    mfaEnabled: plan.mfaEnabled ?? false,
    ipAllowlistEnabled: plan.ipAllowlistEnabled ?? false,
    gdprComplianceEnabled: plan.gdprComplianceEnabled ?? false,
    trialDays: String(plan.trialDays ?? 0),
    contactUsForPricing: plan.contactUsForPricing,
    monthlyPrice: plan.monthlyPrice ?? '',
    yearlyPrice: plan.yearlyPrice ?? '',
    featuresDescription: plan.featuresDescription ?? '',
  };
}

function formValuesToRequest(values: PlanFormValues) {
  return {
    name: values.name,
    description: values.description || null,
    stripeMonthlyPriceId: values.stripeMonthlyPriceId || null,
    stripeYearlyPriceId: values.stripeYearlyPriceId || null,
    activeFlowsLimit: values.activeFlowsLimit ? Number(values.activeFlowsLimit) : null,
    projectsLimit: values.projectsLimit ? Number(values.projectsLimit) : null,
    includedAiCredits: Number(values.includedAiCredits) || 0,
    includedWebSearches: Number(values.includedWebSearches) || 0,
    teamProjectsLimit: values.teamProjectsLimit,
    agentsLimit: values.agentsLimit ? Number(values.agentsLimit) : null,
    chatbotsLimit: values.chatbotsLimit ? Number(values.chatbotsLimit) : null,
    knowledgeBaseDocumentsLimit: values.knowledgeBaseDocumentsLimit ? Number(values.knowledgeBaseDocumentsLimit) : null,
    scheduledTasksLimit: values.scheduledTasksLimit ? Number(values.scheduledTasksLimit) : null,
    channelsLimit: values.channelsLimit ? Number(values.channelsLimit) : null,
    mcpToolsLimit: values.mcpToolsLimit ? Number(values.mcpToolsLimit) : null,
    usersLimit: values.usersLimit ? Number(values.usersLimit) : null,
    forgeSandboxesLimit: values.forgeSandboxesLimit ? Number(values.forgeSandboxesLimit) : null,
    includedSandboxHours: Number(values.includedSandboxHours) || 0,
    orgChartMaxDepth: values.orgChartMaxDepth ? Number(values.orgChartMaxDepth) : null,
    orgChartMaxPositionsPerProject: values.orgChartMaxPositionsPerProject ? Number(values.orgChartMaxPositionsPerProject) : null,
    orgChartMaxDirectReportsPerManager: values.orgChartMaxDirectReportsPerManager ? Number(values.orgChartMaxDirectReportsPerManager) : null,
    orgChartMaxLayerWidth: values.orgChartMaxLayerWidth ? Number(values.orgChartMaxLayerWidth) : null,
    sortOrder: Number(values.sortOrder) || 0,
    isActive: values.isActive,
    isDefault: values.isDefault,
    knowledgeBaseEnabled: values.knowledgeBaseEnabled,
    mcpEnabled: values.mcpEnabled,
    agentsEnabled: values.agentsEnabled,
    chatbotsEnabled: values.chatbotsEnabled,
    analyticsEnabled: values.analyticsEnabled,
    auditLogEnabled: values.auditLogEnabled,
    embeddingEnabled: values.embeddingEnabled,
    globalConnectionsEnabled: values.globalConnectionsEnabled,
    managePiecesEnabled: values.managePiecesEnabled,
    manageTemplatesEnabled: values.manageTemplatesEnabled,
    customAppearanceEnabled: values.customAppearanceEnabled,
    customDomainsEnabled: values.customDomainsEnabled,
    projectRolesEnabled: values.projectRolesEnabled,
    apiKeysEnabled: values.apiKeysEnabled,
    ssoEnabled: values.ssoEnabled,
    customRolesEnabled: values.customRolesEnabled,
    eventStreamingEnabled: values.eventStreamingEnabled,
    environmentsEnabled: values.environmentsEnabled,
    tablesEnabled: values.tablesEnabled,
    forgeEnabled: values.forgeEnabled,
    managedOAuthEnabled: values.managedOAuthEnabled,
    showPoweredBy: values.showPoweredBy,
    mfaEnabled: values.mfaEnabled,
    ipAllowlistEnabled: values.ipAllowlistEnabled,
    gdprComplianceEnabled: values.gdprComplianceEnabled,
    trialDays: Number(values.trialDays) || 0,
    contactUsForPricing: values.contactUsForPricing,
    monthlyPrice: values.monthlyPrice || null,
    yearlyPrice: values.yearlyPrice || null,
    featuresDescription: values.featuresDescription || null,
  };
}

type PlanDialogProps = {
  plan?: FloBytePlanDefinition;
  children: React.ReactNode;
  onDone: () => void;
};

function PlanDialog({ plan, children, onDone }: PlanDialogProps) {
  const [open, setOpen] = useState(false);
  const isEdit = !!plan;
  const createMutation = planDefinitionMutations.useCreate();
  const updateMutation = planDefinitionMutations.useUpdate();

  const form = useForm<PlanFormValues>({
    defaultValues: plan ? planToFormValues(plan) : defaultFormValues,
  });

  useEffect(() => {
    if (open) {
      form.reset(plan ? planToFormValues(plan) : defaultFormValues);
    }
  }, [open]);

  const handleSubmit = form.handleSubmit(async (values) => {
    const data = formValuesToRequest(values);
    if (isEdit) {
      await updateMutation.mutateAsync({ id: plan.id, data });
    } else {
      await createMutation.mutateAsync(data as any);
    }
    setOpen(false);
    onDone();
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? t('Edit Plan') : t('New Plan')}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={handleSubmit}>
            <ScrollArea className="h-[60vh] pr-4">
              <div className="space-y-6">
                {/* Basic */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t('Basic')}</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Name')}</FormLabel>
                          <FormControl>
                            <Input placeholder="Starter" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="sortOrder"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Sort Order')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder="0" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Description')}</FormLabel>
                        <FormControl>
                          <Input placeholder={t('Optional description')} {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <div className="flex gap-6">
                    <FormField
                      control={form.control}
                      name="isActive"
                      render={({ field }) => (
                        <FormItem className="flex items-center gap-2 space-y-0">
                          <FormControl>
                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                          </FormControl>
                          <FormLabel className="m-0">{t('Active')}</FormLabel>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="isDefault"
                      render={({ field }) => (
                        <FormItem className="flex items-center gap-2 space-y-0">
                          <FormControl>
                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                          </FormControl>
                          <FormLabel className="m-0">{t('Default for new accounts')}</FormLabel>
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                {/* Pricing Display */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t('Pricing Display')}</h3>
                  <FormField
                    control={form.control}
                    name="trialDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Trial Period (days)')}</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="0" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="contactUsForPricing"
                    render={({ field }) => (
                      <FormItem className="flex items-center gap-2 space-y-0">
                        <FormControl>
                          <Switch checked={field.value} onCheckedChange={field.onChange} />
                        </FormControl>
                        <FormLabel className="m-0">{t('Show "Contact Us" instead of price')}</FormLabel>
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <FormField
                      control={form.control}
                      name="monthlyPrice"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Monthly Price (display)')}</FormLabel>
                          <FormControl>
                            <Input placeholder="$29" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="yearlyPrice"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Yearly Price (display)')}</FormLabel>
                          <FormControl>
                            <Input placeholder="$24" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="featuresDescription"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Feature Highlights (one per line)')}</FormLabel>
                        <FormControl>
                          <textarea
                            className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            placeholder={`5 active flows\n100 AI credits\nKnowledge Base`}
                            {...field}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Stripe */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t('Stripe')}</h3>
                  <FormField
                    control={form.control}
                    name="stripeMonthlyPriceId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Monthly Price ID')}</FormLabel>
                        <FormControl>
                          <Input placeholder="price_..." {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="stripeYearlyPriceId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Yearly Price ID')}</FormLabel>
                        <FormControl>
                          <Input placeholder="price_..." {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Limits */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t('Limits')}</h3>
                  <div className="grid grid-cols-3 gap-3">
                    <FormField
                      control={form.control}
                      name="activeFlowsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Active Flows')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="projectsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Projects')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="includedAiCredits"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('AI Credits')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder="0" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="includedWebSearches"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Web Searches')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder="50" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <FormField
                      control={form.control}
                      name="agentsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Agents')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="chatbotsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Chatbots')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="knowledgeBaseDocumentsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('KB Documents')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="scheduledTasksLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Scheduled Tasks')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="channelsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Channels')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="mcpToolsLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('MCP Tools')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="usersLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Users')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="forgeSandboxesLimit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Sandboxes')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder={t('Unlimited')} {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="includedSandboxHours"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Included Sandbox Hours')}</FormLabel>
                          <FormControl>
                            <Input type="number" placeholder="0" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Org Chart Safety Limits — added 2026-04 after the
                      1759-position runaway. NULL/empty fields fall back to
                      hardcoded defaults (5/200/8/30). */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      {t('Org Chart Safety Limits')}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      {t('Caps autonomous goal decomposition. Leave blank for the platform default.')}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <FormField
                        control={form.control}
                        name="orgChartMaxDepth"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Max Depth')}</FormLabel>
                            <FormControl>
                              <Input type="number" min={1} max={10} placeholder="5" {...field} />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="orgChartMaxPositionsPerProject"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Max Positions / Project')}</FormLabel>
                            <FormControl>
                              <Input type="number" min={1} max={1000} placeholder="200" {...field} />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="orgChartMaxDirectReportsPerManager"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Max Direct Reports / Manager')}</FormLabel>
                            <FormControl>
                              <Input type="number" min={1} max={50} placeholder="8" {...field} />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="orgChartMaxLayerWidth"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Max Per Layer')}</FormLabel>
                            <FormControl>
                              <Input type="number" min={1} max={200} placeholder="30" {...field} />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t('Max Per Layer caps the total number of positions at any single depth. Defense in depth against fan-out runaway even if direct-reports caps are bypassed.')}
                    </p>
                  </div>

                  <FormField
                    control={form.control}
                    name="teamProjectsLimit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Team Projects Limit')}</FormLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder={t('Select limit...')} />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="NONE">{t('None')}</SelectItem>
                            <SelectItem value="ONE">{t('One')}</SelectItem>
                            <SelectItem value="UNLIMITED">{t('Unlimited')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Features */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t('Features')}</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {FEATURE_FLAGS.map(({ key, label }) => (
                      <FormField
                        key={key}
                        control={form.control}
                        name={key as keyof PlanFormValues}
                        render={({ field }) => (
                          <FormItem className="flex items-center gap-2 space-y-0">
                            <FormControl>
                              <Checkbox
                                checked={field.value as boolean}
                                onCheckedChange={field.onChange}
                              />
                            </FormControl>
                            <Label className="font-normal cursor-pointer">{label}</Label>
                          </FormItem>
                        )}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </ScrollArea>

            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('Cancel')}
              </Button>
              <Button
                type="submit"
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {isEdit ? t('Save Changes') : t('Create Plan')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

type AssignPlanDialogProps = {
  platform: PlatformSummary;
  children: React.ReactNode;
};

function formatPlanPrice(amountCents: number, currency: string, interval: string): string {
  if (amountCents === 0) return t('Free');
  const amount = (amountCents / 100).toLocaleString(undefined, {
    style: 'currency',
    currency: currency || 'USD',
  });
  const per =
    interval === 'yearly' ? t('/yr') : interval === 'monthly' ? t('/mo') : `/${interval}`;
  return `${amount}${per}`;
}

function AssignPlanDialog({ platform, children }: AssignPlanDialogProps) {
  const [open, setOpen] = useState(false);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>('');
  const assignMutation = planDefinitionMutations.useAssignPlan();
  // Fetch the Lago plan catalog (source of truth) only while the dialog is open.
  const { data: lagoPlans, isLoading: plansLoading } =
    planDefinitionQueries.useLagoPlans(open);

  const handleAssign = async () => {
    if (!selectedPlanCode) return;
    await assignMutation.mutateAsync({ platformId: platform.id, planCode: selectedPlanCode });
    setOpen(false);
    setSelectedPlanCode('');
  };

  const hasPlans = !!lagoPlans && lagoPlans.length > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('Assign Plan')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <p className="text-sm text-muted-foreground mb-1">{t('Organization')}</p>
            <p className="font-medium">{platform.name}</p>
          </div>
          {platform.plan && (
            <div>
              <p className="text-sm text-muted-foreground mb-1">{t('Current Plan')}</p>
              <p className="text-sm">{platform.plan}</p>
            </div>
          )}
          <div className="space-y-1">
            <Label>{t('New Plan')}</Label>
            <Select value={selectedPlanCode} onValueChange={setSelectedPlanCode}>
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    plansLoading ? t('Loading plans…') : t('Select a plan...')
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {lagoPlans?.map((plan) => (
                  <SelectItem key={plan.code} value={plan.code}>
                    {plan.name} —{' '}
                    {formatPlanPrice(plan.amountCents, plan.currency, plan.interval)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!plansLoading && !hasPlans && (
              <p className="text-xs text-destructive mt-1">
                {t(
                  'No plans returned from Lago. Check that billing is configured (AP_LAGO_API_KEY) and the org has plans.',
                )}
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={handleAssign}
            disabled={!selectedPlanCode}
            loading={assignMutation.isPending}
          >
            {t('Assign Plan')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const PlanManagementPage = () => {
  const navigate = useNavigate();
  const { data, isLoading, refetch } = planDefinitionQueries.usePlanDefinitions();
  const { data: platforms, isLoading: platformsLoading } = planDefinitionQueries.usePlatformsEnriched();
  const deleteMutation = planDefinitionMutations.useDelete();
  const deletePlatformMutation = planDefinitionMutations.useDeletePlatform();

  const plansList = data?.data ?? [];

  const planColumns: ColumnDef<RowDataWithActions<FloBytePlanDefinition>>[] = [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2 font-medium">
          {row.original.name}
          {row.original.isDefault && (
            <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full">{t('Default')}</span>
          )}
          {!row.original.isActive && (
            <span className="text-xs text-muted-foreground">{t('(inactive)')}</span>
          )}
        </div>
      ),
    },
    {
      id: 'pricing',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Pricing')} icon={CreditCard} />
      ),
      cell: ({ row }) => {
        if (row.original.contactUsForPricing) {
          return <span className="text-xs font-medium text-primary">{t('Contact Us')}</span>;
        }
        return (
          <div className="text-xs text-muted-foreground">
            {row.original.monthlyPrice || '—'}{row.original.yearlyPrice ? ` / ${row.original.yearlyPrice}` : ''}
          </div>
        );
      },
    },
    {
      accessorKey: 'trialDays',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Trial')} />
      ),
      cell: ({ row }) => (
        <div>{(row.original as any).trialDays ? `${(row.original as any).trialDays}d` : '—'}</div>
      ),
    },
    {
      accessorKey: 'activeFlowsLimit',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Flows')} />
      ),
      cell: ({ row }) => (
        <div>{row.original.activeFlowsLimit ?? t('∞')}</div>
      ),
    },
    {
      accessorKey: 'includedAiCredits',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('AI Credits')} />
      ),
      cell: ({ row }) => <div>{row.original.includedAiCredits}</div>,
    },
    {
      accessorKey: 'includedWebSearches',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Web Searches')} />
      ),
      cell: ({ row }) => <div>{row.original.includedWebSearches}</div>,
    },
    {
      id: 'features',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Features')} />
      ),
      cell: ({ row }) => {
        const plan = row.original;
        const enabledCount = FEATURE_FLAGS.filter(
          ({ key }) => plan[key] === true,
        ).length;
        return (
          <div className="text-sm text-muted-foreground">
            {enabledCount} / {FEATURE_FLAGS.length}
          </div>
        );
      },
    },
    {
      id: 'active',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Active')} />
      ),
      cell: ({ row }) =>
        row.original.isActive ? (
          <Check className="size-4 text-green-500" />
        ) : (
          <X className="size-4 text-muted-foreground" />
        ),
    },
  ];

  const platformColumns: ColumnDef<RowDataWithActions<FloByteAdminPlatformSummary>>[] = [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Organization')} icon={Building2} />
      ),
      cell: ({ row }) => (
        <div className="font-medium">{row.original.name}</div>
      ),
    },
    {
      accessorKey: 'lagoPlan',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Lago Plan')} icon={BookOpen} />
      ),
      cell: ({ row }) => (
        <div className="flex flex-col gap-0.5">
          {row.original.lagoPlan ? (
            <span className="inline-flex w-fit items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {row.original.lagoPlan}
            </span>
          ) : (
            <span className="text-muted-foreground text-sm">{t('No Lago plan')}</span>
          )}
          {row.original.plan ? (
            <span className="text-[10px] text-muted-foreground">{t('billing')}: {row.original.plan}</span>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'userCount',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Users')} icon={Users} />
      ),
      cell: ({ row }) => <div>{row.original.userCount}</div>,
    },
    {
      accessorKey: 'projectCount',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Projects')} icon={FolderKanban} />
      ),
      cell: ({ row }) => <div>{row.original.projectCount}</div>,
    },
    {
      accessorKey: 'memoryItemCount',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Memory Objects')} icon={Database} />
      ),
      cell: ({ row }) => <div>{row.original.memoryItemCount.toLocaleString()}</div>,
    },
    {
      accessorKey: 'created',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Created')} icon={Calendar} />
      ),
      cell: ({ row }) => (
        <div className="text-xs text-muted-foreground">
          {formatUtils.formatDate(new Date(row.original.created))}
        </div>
      ),
    },
  ];

  return (
    <div className="flex-col w-full">
      <DashboardPageHeader
        title={t('Plan Management')}
        description={t('Define plan tiers and assign them to organizations')}
      >
        <PlanDialog onDone={refetch}>
          <Button size="sm" className="flex items-center gap-2">
            <Plus className="size-4" />
            {t('New Plan')}
          </Button>
        </PlanDialog>
      </DashboardPageHeader>

      <div className="px-4">
        <Tabs defaultValue="plans">
          <TabsList className="mb-4">
            <TabsTrigger value="plans">{t('Plans')}</TabsTrigger>
            <TabsTrigger value="organizations">{t('Organizations')}</TabsTrigger>
            <TabsTrigger value="settings">{t('Settings')}</TabsTrigger>
          </TabsList>

          <TabsContent value="settings">
            <MarketplaceSettingsTab />
          </TabsContent>

          <TabsContent value="plans">
            <DataTable
              emptyStateTextTitle={t('No plans defined')}
              emptyStateTextDescription={t('Create your first plan to get started')}
              emptyStateIcon={<LayoutList className="size-14" />}
              columns={planColumns}
              page={data}
              isLoading={isLoading}
              actions={[
                (row) => (
                  <div className="flex items-end justify-end gap-1">
                    <PlanDialog plan={row} onDone={refetch}>
                      <Button variant="ghost" className="size-8 p-0">
                        <Pencil className="size-4" />
                      </Button>
                    </PlanDialog>
                    <ConfirmationDeleteDialog
                      title={t('Delete Plan')}
                      message={t('Are you sure you want to delete this plan?')}
                      entityName={t('Plan')}
                      mutationFn={async () => {
                        await deleteMutation.mutateAsync(row.id);
                      }}
                    >
                      <Button
                        variant="ghost"
                        className="size-8 p-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Trash className="size-4 text-destructive" />
                      </Button>
                    </ConfirmationDeleteDialog>
                  </div>
                ),
              ]}
            />
          </TabsContent>

          <TabsContent value="organizations">
            <DataTable
              emptyStateTextTitle={t('No organizations found')}
              emptyStateTextDescription={t('Organizations will appear here once they sign up')}
              emptyStateIcon={<Building2 className="size-14" />}
              columns={platformColumns}
              page={
                platforms
                  ? { data: platforms, next: null, previous: null }
                  : undefined
              }
              isLoading={platformsLoading}
              actions={[
                (row) => (
                  <div className="flex items-end justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex items-center gap-1.5"
                      onClick={() => navigate(`/platform/super-admin/organizations/${row.id}`)}
                    >
                      <Eye className="size-3.5" />
                      {t('View')}
                    </Button>
                    <AssignPlanDialog platform={row}>
                      <Button variant="outline" size="sm" className="flex items-center gap-1.5">
                        <BookOpen className="size-3.5" />
                        {t('Assign Plan')}
                      </Button>
                    </AssignPlanDialog>
                    <ConfirmationDeleteDialog
                      title={t('Delete Organization')}
                      message={t(
                        'This will permanently delete the organization "{name}" and all its data including users, projects, flows, and agents. Type the organization name to confirm.',
                        { name: row.name },
                      )}
                      entityName={row.name}
                      mutationFn={async () => {
                        await deletePlatformMutation.mutateAsync(row.id);
                      }}
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Trash className="size-3.5 text-destructive" />
                      </Button>
                    </ConfirmationDeleteDialog>
                  </div>
                ),
              ]}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

PlanManagementPage.displayName = 'PlanManagementPage';
export { PlanManagementPage };
