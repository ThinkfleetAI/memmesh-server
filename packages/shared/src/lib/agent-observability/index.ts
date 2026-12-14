import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum AgentMetricType {
    TOKEN_USAGE = 'TOKEN_USAGE',
    TOOL_CALLS = 'TOOL_CALLS',
    ERRORS = 'ERRORS',
    LATENCY_MS = 'LATENCY_MS',
    COST_CENTS = 'COST_CENTS',
    CONVERSATIONS = 'CONVERSATIONS',
}

export enum MetricPeriod {
    HOURLY = 'HOURLY',
    DAILY = 'DAILY',
}

export enum AlertSeverity {
    WARNING = 'WARNING',
    CRITICAL = 'CRITICAL',
}

export enum AlertStatus {
    ACTIVE = 'ACTIVE',
    RESOLVED = 'RESOLVED',
    ACKNOWLEDGED = 'ACKNOWLEDGED',
}

export const AgentMetric = Type.Object({
    ...BaseModelSchema,
    chatbotId: Nullable(ApId),
    projectId: ApId,
    platformId: Type.String(),
    metricType: Type.Enum(AgentMetricType),
    period: Type.Enum(MetricPeriod),
    periodStart: Type.String(),
    value: Type.Number(),
    metadata: Type.Optional(Type.Unknown()),
})
export type AgentMetric = Static<typeof AgentMetric>

export const AgentAlert = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    platformId: Type.String(),
    chatbotId: Nullable(ApId),
    severity: Type.Enum(AlertSeverity),
    status: Type.Enum(AlertStatus),
    title: Type.String(),
    description: Type.String(),
    metricType: Type.Optional(Type.Enum(AgentMetricType)),
    threshold: Type.Optional(Type.Number()),
    currentValue: Type.Optional(Type.Number()),
    resolvedAt: Type.Optional(Nullable(Type.String())),
    acknowledgedAt: Type.Optional(Nullable(Type.String())),
})
export type AgentAlert = Static<typeof AgentAlert>

export const ObservabilityOverview = Type.Object({
    activeAgents: Type.Number(),
    todayConversations: Type.Number(),
    todayTokens: Type.Number(),
    todayErrors: Type.Number(),
    todayCostCents: Type.Number(),
    activeAlerts: Type.Number(),
})
export type ObservabilityOverview = Static<typeof ObservabilityOverview>

export const ListMetricsRequest = Type.Object({
    chatbotId: Type.Optional(Type.String()),
    metricType: Type.Optional(Type.Enum(AgentMetricType)),
    period: Type.Optional(Type.Enum(MetricPeriod)),
    startDate: Type.Optional(Type.String()),
    endDate: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
})
export type ListMetricsRequest = Static<typeof ListMetricsRequest>

export const ListAlertsRequest = Type.Object({
    status: Type.Optional(Type.Enum(AlertStatus)),
    severity: Type.Optional(Type.Enum(AlertSeverity)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
})
export type ListAlertsRequest = Static<typeof ListAlertsRequest>
