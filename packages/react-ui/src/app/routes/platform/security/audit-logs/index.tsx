import { AuditEvent, FloByteEventName, isNil } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckIcon,
  ChevronDown,
  ChevronRight,
  Download,
  FileCheck,
  Folder,
  Globe,
  History,
  Key,
  Link2,
  ListFilter,
  Lock,
  Shield,
  ShieldCheck,
  Users,
  UserMinus,
  UserPlus,
  Wand,
  Wrench,
  Workflow,
  Database,
  FileText,
  User,
  Clock,
  Fingerprint,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import LockedFeatureGuard from '@/app/components/locked-feature-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CURSOR_QUERY_PARAM,
  DataTable,
  DataTableFilters,
  LIMIT_QUERY_PARAM,
} from '@/components/ui/data-table';
import { DataTableColumnHeader } from '@/components/ui/data-table/data-table-column-header';
import { FormattedDate } from '@/components/ui/formatted-date';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { auditEventsApi } from '@/features/platform-admin/lib/audit-events-api';
import { platformHooks } from '@/hooks/platform-hooks';
import { platformUserHooks } from '@/hooks/platform-user-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { formatUtils } from '@/lib/utils';

export default function AuditLogsPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const [searchParams] = useSearchParams();
  const { data: projects } = projectCollectionUtils.useAll();
  const { data: users } = platformUserHooks.useUsers();
  const [exportingCsv, setExportingCsv] = useState(false);

  const filters: DataTableFilters<keyof AuditEvent>[] = [
    {
      type: 'select',
      title: t('Action'),
      accessorKey: 'action',
      options: Object.values(FloByteEventName).map((action) => {
        return {
          label: formatUtils.convertEnumToHumanReadable(action),
          value: action,
        };
      }),
      icon: Wand,
    },
    {
      type: 'select',
      title: t('Performed By'),
      accessorKey: 'userId',
      options:
        users?.data?.map((user) => {
          return {
            label: user.email,
            value: user.id,
          };
        }) ?? [],
      icon: Users,
    },
    {
      type: 'select',
      title: t('Project'),
      accessorKey: 'projectId',
      options:
        projects?.map((project) => {
          return {
            label: project.displayName,
            value: project.id,
          };
        }) ?? [],
      icon: Folder,
    },
    {
      type: 'date',
      title: t('Created'),
      accessorKey: 'created',
      icon: CheckIcon,
    },
  ];

  const { data: auditLogsData, isLoading } = useQuery({
    queryKey: ['audit-logs', searchParams.toString()],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const cursor = searchParams.get(CURSOR_QUERY_PARAM);
      const limit = searchParams.get(LIMIT_QUERY_PARAM);
      const action = searchParams.getAll('action') as FloByteEventName[];
      const projectId = searchParams.get('projectId');
      const userId = searchParams.get('userId');
      return auditEventsApi.list({
        cursor: cursor ?? undefined,
        limit: limit ? parseInt(limit) : undefined,
        action: action.length > 0 ? action : undefined,
        projectId: projectId ?? undefined,
        userId: userId ?? undefined,
        createdBefore: searchParams.get('createdBefore') ?? undefined,
        createdAfter: searchParams.get('createdAfter') ?? undefined,
      });
    },
  });

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const action = searchParams.getAll('action') as FloByteEventName[];
      const projectId = searchParams.get('projectId');
      const userId = searchParams.get('userId');
      const csvData = await auditEventsApi.exportCsv({
        action: action.length > 0 ? action : undefined,
        projectId: projectId ?? undefined,
        userId: userId ?? undefined,
        createdBefore: searchParams.get('createdBefore') ?? undefined,
        createdAfter: searchParams.get('createdAfter') ?? undefined,
      });
      const blob = new Blob([csvData], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t('Audit logs exported successfully'));
    } catch {
      internalErrorToast();
    } finally {
      setExportingCsv(false);
    }
  };

  const isEnabled = platform.plan.auditLogEnabled;
  return (
    <LockedFeatureGuard
      featureKey="AUDIT_LOGS"
      locked={!isEnabled}
      lockTitle={t('Unlock Audit Logs')}
      lockDescription={t(
        'Comply with internal and external security policies by tracking activities done within your account',
      )}
    >
      <div className="flex flex-col  w-full">
        <DashboardPageHeader
          description={t('Track activities done within your platform')}
          title={t('Audit Logs')}
        >
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={exportingCsv}
            loading={exportingCsv}
            className="flex items-center gap-2"
          >
            <Download className="size-4" />
            {t('Export CSV')}
          </Button>
        </DashboardPageHeader>
        <DataTable
          emptyStateTextTitle={t('No audit logs found')}
          emptyStateTextDescription={t(
            'Come back later when you have some activity to audit',
          )}
          emptyStateIcon={<History className="size-14" />}
          filters={filters}
          columns={[
            {
              accessorKey: 'resource',
              size: 120,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Resource')}
                  icon={Database}
                />
              ),
              cell: ({ row }) => {
                const icon = convertToIcon(row.original);
                if (isNil(icon?.icon)) {
                  return <div className="text-left"></div>;
                }
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-left flex items-center gap-2">
                        {icon.icon} {icon.tooltip}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      {icon.tooltip}
                    </TooltipContent>
                  </Tooltip>
                );
              },
            },
            {
              accessorKey: 'details',
              size: 200,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Details')}
                  icon={FileText}
                />
              ),
              cell: ({ row }) => {
                return (
                  <div className="text-left">
                    {convertToDetails(row.original)}
                  </div>
                );
              },
            },
            {
              accessorKey: 'userId',
              size: 180,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Performed By')}
                  icon={User}
                />
              ),
              cell: ({ row }) => {
                return (
                  <div className="text-left">{row.original.userEmail}</div>
                );
              },
            },
            {
              accessorKey: 'action',
              size: 150,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Action')}
                  icon={Wand}
                />
              ),
              cell: ({ row }) => {
                return (
                  <div className="text-left">
                    {formatUtils.convertEnumToHumanReadable(
                      row.original.action,
                    )}
                  </div>
                );
              },
            },
            {
              accessorKey: 'signature',
              size: 80,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Verified')}
                  icon={ShieldCheck}
                />
              ),
              cell: ({ row }) => {
                const signature = row.original.signature;
                if (!signature) {
                  return (
                    <div className="text-left text-muted-foreground">-</div>
                  );
                }
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center gap-1">
                        <Badge variant="success" className="text-xs gap-1">
                          <ShieldCheck className="size-3" />
                          {t('Signed')}
                        </Badge>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[300px]">
                      <div className="space-y-1">
                        <p className="text-xs font-medium">
                          {t('Tamper-proof signature')}
                        </p>
                        <p className="text-xs font-mono break-all">
                          {signature.slice(0, 32)}...
                        </p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              },
            },
            {
              accessorKey: 'projectId',
              size: 150,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Project')}
                  icon={Folder}
                />
              ),
              cell: ({ row }) => {
                return row.original.projectId ? (
                  <Link to={`/projects/${row.original.projectId}`}>
                    <div className="text-left text-primary hover:underline">
                      {row.original.projectDisplayName ?? row.original.projectId}
                    </div>
                  </Link>
                ) : (
                  <div className="text-left">{t('N/A')}</div>
                );
              },
            },
            {
              accessorKey: 'created',
              size: 150,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Created')}
                  icon={Clock}
                />
              ),
              cell: ({ row }) => {
                return (
                  <div className="text-left">
                    <FormattedDate date={new Date(row.original.created)} />
                  </div>
                );
              },
            },
            {
              accessorKey: 'data',
              size: 120,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('Data')}
                  icon={Database}
                />
              ),
              cell: ({ row }) => {
                const data = row.original.data;
                if (
                  !data ||
                  (typeof data === 'object' &&
                    Object.keys(data as object).length === 0)
                ) {
                  return (
                    <div className="text-left text-muted-foreground">-</div>
                  );
                }
                return (
                  <EnhancedDataCell
                    json={data}
                    action={row.original.action}
                  />
                );
              },
            },
          ]}
          page={auditLogsData}
          isLoading={isLoading}
        />
      </div>
    </LockedFeatureGuard>
  );
}

/** Enhanced data cell that shows structured data for known event types */
function EnhancedDataCell({
  json,
  action,
}: {
  json: unknown;
  action: string;
}) {
  const [open, setOpen] = useState(false);
  const data = json as Record<string, unknown> | undefined;

  // Show structured summary for known data shapes
  const structuredFields = extractStructuredFields(action, data);

  return (
    <div className="text-left">
      <button
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        {open ? (
          <ChevronDown className="size-3" />
        ) : (
          <ChevronRight className="size-3" />
        )}
        {structuredFields.length > 0 ? (
          <span className="text-foreground">
            {structuredFields[0].label}: {structuredFields[0].value}
          </span>
        ) : (
          t('Details')
        )}
      </button>
      {open && (
        <div className="mt-1 space-y-1">
          {structuredFields.length > 0 && (
            <div className="rounded bg-muted/50 p-2 space-y-1">
              {structuredFields.map((field, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground font-medium">
                    {field.label}:
                  </span>
                  <span>{field.value}</span>
                </div>
              ))}
            </div>
          )}
          <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">
            {JSON.stringify(json, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

function extractStructuredFields(
  action: string,
  data: Record<string, unknown> | undefined,
): { label: string; value: string }[] {
  if (!data) return [];
  const fields: { label: string; value: string }[] = [];

  // Tool source info
  if (data.toolSource) {
    fields.push({ label: t('Source'), value: String(data.toolSource) });
  }
  // Model info
  if (data.model) {
    fields.push({ label: t('Model'), value: String(data.model) });
  }
  // Duration
  if (data.durationMs != null) {
    fields.push({ label: t('Duration'), value: `${data.durationMs}ms` });
  }
  // Token usage
  if (data.totalTokens != null) {
    fields.push({
      label: t('Tokens'),
      value: String(data.totalTokens),
    });
  }
  if (data.usage && typeof data.usage === 'object') {
    const usage = data.usage as Record<string, unknown>;
    if (usage.totalTokens != null) {
      fields.push({
        label: t('Tokens'),
        value: String(usage.totalTokens),
      });
    }
  }
  // Shield events
  if (action.startsWith('shield.')) {
    if (data.ruleId) {
      fields.push({ label: t('Rule'), value: String(data.ruleId) });
    }
    if (data.severity) {
      fields.push({ label: t('Severity'), value: String(data.severity) });
    }
    if (data.reason) {
      fields.push({
        label: t('Reason'),
        value: String(data.reason).slice(0, 80),
      });
    }
  }
  // Compliance events
  if (action.startsWith('compliance.')) {
    if (data.targetUserId) {
      fields.push({
        label: t('Target User'),
        value: String(data.targetUserId),
      });
    }
    if (data.fieldsAnonymized != null) {
      fields.push({
        label: t('Fields Anonymized'),
        value: String(data.fieldsAnonymized),
      });
    }
  }

  return fields;
}

function convertToIcon(event: AuditEvent) {
  switch (event.action) {
    case FloByteEventName.FLOW_CREATED:
    case FloByteEventName.FLOW_DELETED:
    case FloByteEventName.FLOW_PUBLISHED:
      return {
        icon: <Workflow className="size-4" />,
        tooltip: t('Flow'),
      };
    case FloByteEventName.CONNECTION_CREATED:
    case FloByteEventName.CONNECTION_DELETED:
      return {
        icon: <Link2 className="size-4" />,
        tooltip: t('Connection'),
      };
    case FloByteEventName.USER_SIGNED_IN:
      return {
        icon: <Users className="size-4" />,
        tooltip: t('User'),
      };
    case FloByteEventName.SIGNING_KEY_CREATED:
    case FloByteEventName.SIGNING_KEY_DELETED:
      return {
        icon: <Key className="size-4" />,
        tooltip: t('Signing Key'),
      };
    case FloByteEventName.API_KEY_CREATED:
    case FloByteEventName.API_KEY_DELETED:
    case FloByteEventName.API_KEY_SCOPED:
      return {
        icon: <Key className="size-4" />,
        tooltip: t('API Key'),
      };
    case FloByteEventName.AGENT_TOOL_CALLED:
      return {
        icon: <Wrench className="size-4" />,
        tooltip: t('Agent Tool'),
      };
    case FloByteEventName.AGENT_CONVERSATION:
      return {
        icon: <Bot className="size-4" />,
        tooltip: t('Agent'),
      };
    case FloByteEventName.AGENT_TOOLS_SELECTED:
      return {
        icon: <ListFilter className="size-4" />,
        tooltip: t('Tool Selection'),
      };
    case FloByteEventName.AGENT_LLM_CALL:
      return {
        icon: <Brain className="size-4" />,
        tooltip: t('LLM Call'),
      };
    case FloByteEventName.AGENT_ERROR:
      return {
        icon: <AlertTriangle className="size-4 text-destructive" />,
        tooltip: t('Agent Error'),
      };
    // Compliance events
    case FloByteEventName.COMPLIANCE_DATA_EXPORTED:
      return {
        icon: <Download className="size-4 text-primary" />,
        tooltip: t('Compliance Export'),
      };
    case FloByteEventName.COMPLIANCE_DATA_ERASED:
      return {
        icon: <FileCheck className="size-4 text-destructive" />,
        tooltip: t('Compliance Erasure'),
      };
    // Enterprise security events
    case FloByteEventName.SSO_LOGIN_FAILED:
    case FloByteEventName.SSO_LOGIN:
      return {
        icon: <Lock className="size-4" />,
        tooltip: t('SSO'),
      };
    case FloByteEventName.MFA_ENABLED:
    case FloByteEventName.MFA_DISABLED:
      return {
        icon: <Fingerprint className="size-4" />,
        tooltip: t('MFA'),
      };
    case FloByteEventName.IP_BLOCKED:
      return {
        icon: <Globe className="size-4 text-destructive" />,
        tooltip: t('IP Blocked'),
      };
    case FloByteEventName.PROJECT_MEMBER_ADDED:
      return {
        icon: <UserPlus className="size-4" />,
        tooltip: t('Member Added'),
      };
    case FloByteEventName.PROJECT_MEMBER_REMOVED:
      return {
        icon: <UserMinus className="size-4" />,
        tooltip: t('Member Removed'),
      };
    default:
      return undefined;
  }
}

function convertToDetails(event: AuditEvent): string {
  const data = event.data as Record<string, unknown> | undefined;
  if (event.action === FloByteEventName.AGENT_TOOL_CALLED && data) {
    const agentName = (data.agentName as string) ?? 'Agent';
    const toolName = (data.toolName as string) ?? 'unknown';
    const success = data.success as boolean;
    const durationMs = data.durationMs as number | undefined;
    const status = success ? 'OK' : 'FAILED';
    const duration = durationMs != null ? ` (${durationMs}ms)` : '';
    return `${agentName} → ${toolName} [${status}]${duration}`;
  }
  if (event.action === FloByteEventName.AGENT_CONVERSATION && data) {
    const agentName = (data.agentName as string) ?? 'Agent';
    const steps = (data.steps as number) ?? 0;
    const toolCalls = (data.toolCallsUsed as number) ?? 0;
    const totalTokens = data.totalTokens as number | undefined;
    const model = (data.model as string) ?? '';
    const tokenStr = totalTokens != null ? `, ${totalTokens} tokens` : '';
    const modelStr = model ? ` [${model}]` : '';
    return `${agentName} (${steps} steps, ${toolCalls} tool calls${tokenStr})${modelStr}`;
  }
  if (event.action === FloByteEventName.AGENT_TOOLS_SELECTED && data) {
    const agentName = (data.agentName as string) ?? 'Agent';
    const selected = (data.selectedToolCount as number) ?? 0;
    const discovered = (data.totalDiscovered as number) ?? 0;
    const method = (data.selectionMethod as string) ?? '';
    return `${agentName}: ${selected}/${discovered} tools selected (${method})`;
  }
  if (event.action === FloByteEventName.AGENT_LLM_CALL && data) {
    const agentName = (data.agentName as string) ?? 'Agent';
    const model = (data.model as string) ?? 'unknown';
    const usage = data.usage as { totalTokens?: number } | undefined;
    const tokens = usage?.totalTokens ?? '?';
    const steps = (data.steps as number) ?? 0;
    return `${agentName}: ${model} (${tokens} tokens, ${steps} steps)`;
  }
  if (event.action === FloByteEventName.AGENT_ERROR && data) {
    const agentName = (data.agentName as string) ?? 'Agent';
    const errorType = (data.errorType as string) ?? 'Error';
    const error = (data.error as string) ?? 'Unknown error';
    return `${agentName}: ${errorType} - ${error.slice(0, 100)}`;
  }
  // Shield event details
  if (event.action.startsWith('shield.') && data) {
    const reason = (data.reason as string) ?? '';
    const model = (data.model as string) ?? '';
    const severity = (data.severity as string) ?? '';
    const parts = [
      model ? `Model: ${model}` : '',
      severity ? `Severity: ${severity}` : '',
      reason ? reason.slice(0, 80) : '',
    ].filter(Boolean);
    return parts.join(' - ') || formatUtils.convertEnumToHumanReadable(event.action);
  }
  // Compliance event details
  if (event.action === FloByteEventName.COMPLIANCE_DATA_EXPORTED && data) {
    const targetEmail = (data.targetEmail as string) ?? '';
    return targetEmail
      ? `Data exported for ${targetEmail}`
      : 'User data exported';
  }
  if (event.action === FloByteEventName.COMPLIANCE_DATA_ERASED && data) {
    const targetEmail = (data.targetEmail as string) ?? '';
    const fieldsAnonymized = (data.fieldsAnonymized as number) ?? 0;
    return targetEmail
      ? `Data erased for ${targetEmail} (${fieldsAnonymized} fields)`
      : `User data erased (${fieldsAnonymized} fields)`;
  }
  if (event.userEmail) {
    return event.userEmail;
  }
  if (event.projectDisplayName) {
    return event.projectDisplayName;
  }
  return formatUtils.convertEnumToHumanReadable(event.action);
}
