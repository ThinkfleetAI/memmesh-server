import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { FlowStatus } from '../flows/flow'
import { UserWithMetaInformation } from '../user'

export enum AnalyticsTimePeriod {
    LAST_WEEK = 'last-week',
    LAST_MONTH = 'last-month',
    ALL_TIME = 'all-time',
}

export const AnalyticsRunsUsageItem = Type.Object({
    day: Type.String(),
    flowId: Type.String(),
    runs: Type.Number(),
})
export type AnalyticsRunsUsageItem = Static<typeof AnalyticsRunsUsageItem>

export const AnalyticsRunsUsage = Type.Array(AnalyticsRunsUsageItem)
export type AnalyticsRunsUsage = Static<typeof AnalyticsRunsUsage>

export const AnalyticsFlowReportItem = Type.Object({
    flowId: Type.String(),
    flowName: Type.String(),
    projectId: Type.String(),
    projectName: Type.String(),
    status: Type.Enum(FlowStatus),
    timeSavedPerRun: Nullable(Type.Number()),
    ownerId: Nullable(Type.String()),
})
export type AnalyticsFlowReportItem = Static<typeof AnalyticsFlowReportItem>

export const AnalyticsFlowReport = Type.Array(AnalyticsFlowReportItem)
export type AnalyticsFlowReport = Static<typeof AnalyticsFlowReport>

export const ProjectLeaderboardItem = Type.Object({
    projectId: Type.String(),
    projectName: Type.String(),
    flowCount: Type.Number(),
    minutesSaved: Nullable(Type.Number()),
})
export type ProjectLeaderboardItem = Static<typeof ProjectLeaderboardItem>

export const UserLeaderboardItem = Type.Object({
    userId: Type.String(),
    flowCount: Type.Number(),
    minutesSaved: Nullable(Type.Number()),
})
export type UserLeaderboardItem = Static<typeof UserLeaderboardItem>

export const AgentLeaderboardItem = Type.Object({
    agentId: Type.String(),
    agentName: Type.String(),
    projectId: Type.String(),
    projectName: Type.String(),
    conversationCount: Type.Number(),
    tasksCompleted: Type.Number(),
    taskSuccessRate: Nullable(Type.Number()),
    messagesProcessed: Type.Number(),
    memoryItems: Type.Number(),
})
export type AgentLeaderboardItem = Static<typeof AgentLeaderboardItem>

export const AgentBenchmark = Type.Object({
    topAgentPercentile: Nullable(Type.Number()),
    avgConversationsPerAgent: Type.Number(),
    avgTaskSuccessRate: Nullable(Type.Number()),
    totalPlatformsContributing: Type.Number(),
    lastUpdated: Type.String(),
})
export type AgentBenchmark = Static<typeof AgentBenchmark>

export const PlatformAnalyticsReport = Type.Object({
    ...BaseModelSchema,
    cachedAt: Type.String(),
    runs: AnalyticsRunsUsage,
    outdated: Type.Boolean(),
    flows: AnalyticsFlowReport,
    platformId: Type.String(),
    users: Type.Array(UserWithMetaInformation),
    agents: Type.Array(AgentLeaderboardItem),
})
export type PlatformAnalyticsReport = Static<typeof PlatformAnalyticsReport>

export const AnalyticsReportRequest = Type.Object({
    timePeriod: Type.Optional(Type.Enum(AnalyticsTimePeriod)),
})
export type AnalyticsReportRequest = Static<typeof AnalyticsReportRequest>

export const LeaderboardRequest = Type.Object({
    timePeriod: Type.Enum(AnalyticsTimePeriod),
})
export type LeaderboardRequest = Static<typeof LeaderboardRequest>