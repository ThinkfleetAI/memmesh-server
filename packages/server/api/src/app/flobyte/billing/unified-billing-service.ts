/**
 * Unified Billing Service
 *
 * Single entry point for all usage tracking across the platform.
 * Replaces 7 separate credit services with one dollar-denominated system.
 *
 * Every usage event (AI inference, web search, browser, SMS, voice, sandbox)
 * is recorded as a UsageRecord with real USD cost, enabling:
 * - Single balance view
 * - Per-agent and per-project cost attribution
 * - Predictable spending caps
 * - Auto-recharge with monthly limits
 */

import { apId, isNil } from '@activepieces/shared'
import { apDayjs } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'
import { Between, MoreThanOrEqual } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { UsageRecordEntity, UsageRecordSchema } from './usage-record-entity'
import { UsageRateEntity, UsageRateSchema } from './usage-rate-entity'
import { floBytePlanRepo } from './billing.service'
import { projectMemberRepo } from '../../project-roles/project-role.service'
import { projectRoleRepo } from '../../project-roles/project-role.service'

const usageRecordRepo = repoFactory<UsageRecordSchema>(UsageRecordEntity)
const usageRateRepo = repoFactory<UsageRateSchema>(UsageRateEntity)

// In-memory rate cache (refreshed every 5 minutes)
let rateCache: Map<string, UsageRateSchema> | null = null
let rateCacheExpiry = 0

async function getRates(): Promise<Map<string, UsageRateSchema>> {
    if (rateCache && Date.now() < rateCacheExpiry) return rateCache
    const rates = await usageRateRepo().find({ where: { isActive: true } })
    rateCache = new Map(rates.map(r => [`${r.category}:${r.subcategory}`, r]))
    rateCacheExpiry = Date.now() + 5 * 60 * 1000
    return rateCache
}

export type UsageCategory = 'ai_inference' | 'web_search' | 'browser' | 'communication' | 'sandbox'

export type RecordUsageParams = {
    platformId: string
    projectId?: string
    chatbotId?: string
    positionId?: string
    conversationId?: string
    category: UsageCategory
    subcategory: string
    units: number
    unitType: string
    provider: string
    metadata?: Record<string, unknown>
}

export type UsageBalance = {
    includedCents: number
    bonusCents: number
    spentCents: number
    remainingCents: number
    capCents: number | null
    periodStart: string | null
    autoRechargeEnabled: boolean
}

export type UsageBreakdown = {
    category: string
    totalCostCents: number
    totalUnits: number
    recordCount: number
}

export const unifiedBillingService = (log: FastifyBaseLogger) => ({

    /**
     * Record a usage event. Looks up rate, calculates cost, deducts from balance.
     * Returns the cost in cents.
     */
    async recordUsage(params: RecordUsageParams): Promise<{ costCents: number; remainingCents: number }> {
        const { platformId, category, subcategory, units, unitType, provider } = params

        // Look up rate
        const rates = await getRates()
        const rateKey = `${category}:${subcategory}`
        const rate = rates.get(rateKey)

        let costCents = 0
        if (rate) {
            costCents = Math.round(units * rate.rateCentsPerUnit)
        }
        else {
            log.debug({ rateKey }, 'No rate found for usage category — recording at $0')
        }

        // Apply enterprise discount
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (plan && (plan as any).commitmentDiscountPercent > 0) {
            costCents = Math.round(costCents * (100 - (plan as any).commitmentDiscountPercent) / 100)
        }

        // Record the usage event
        await usageRecordRepo().insert({
            id: apId(),
            platformId,
            projectId: params.projectId ?? null,
            chatbotId: params.chatbotId ?? null,
            positionId: params.positionId ?? null,
            conversationId: params.conversationId ?? null,
            category,
            subcategory,
            units,
            unitType,
            costCents,
            providerCostCents: null,
            provider,
            metadata: (params.metadata ?? null) as any,
        })

        // Increment spent total on platform plan
        if (costCents > 0) {
            await floBytePlanRepo().increment({ platformId }, 'usageTotalSpentCents' as any, costCents)
        }

        // Get updated balance
        const balance = await this.getBalance(platformId)

        log.info({
            platformId,
            category,
            subcategory,
            units,
            costCents,
            remainingCents: balance.remainingCents,
        }, 'Usage recorded')

        return { costCents, remainingCents: balance.remainingCents }
    },

    /**
     * Check if the platform has budget remaining.
     */
    async checkBudget(platformId: string): Promise<boolean> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) return true // No plan = no limits (shouldn't happen)

        const p = plan as any
        const included = p.includedUsageCents ?? 500
        const bonus = p.usageBonusCents ?? 0
        const spent = p.usageTotalSpentCents ?? 0
        const cap = p.monthlySpendingCapCents

        const remaining = (included + bonus) - spent
        if (remaining <= 0) return false
        if (cap !== null && cap !== undefined && spent >= cap) return false

        return true
    },

    /**
     * Get the current balance for a platform.
     */
    async getBalance(platformId: string): Promise<UsageBalance> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return {
                includedCents: 500,
                bonusCents: 0,
                spentCents: 0,
                remainingCents: 500,
                capCents: null,
                periodStart: null,
                autoRechargeEnabled: false,
            }
        }

        const p = plan as any
        const included = p.includedUsageCents ?? 500
        const bonus = p.usageBonusCents ?? 0
        const spent = p.usageTotalSpentCents ?? 0

        // Check if period needs reset
        const periodStart = p.usagePeriodStart
        if (periodStart) {
            const shouldReset = apDayjs().diff(apDayjs(periodStart), 'month') >= 1
            if (shouldReset) {
                await floBytePlanRepo().update({ platformId }, {
                    usageTotalSpentCents: 0,
                    usageAutoRechargesThisPeriod: 0,
                    usagePeriodStart: new Date().toISOString(),
                    usageLastAlertThreshold: null,
                } as any)
                return {
                    includedCents: included,
                    bonusCents: bonus,
                    spentCents: 0,
                    remainingCents: included + bonus,
                    capCents: p.monthlySpendingCapCents ?? null,
                    periodStart: new Date().toISOString(),
                    autoRechargeEnabled: p.usageAutoRechargeEnabled ?? false,
                }
            }
        }

        return {
            includedCents: included,
            bonusCents: bonus,
            spentCents: spent,
            remainingCents: Math.max(0, (included + bonus) - spent),
            capCents: p.monthlySpendingCapCents ?? null,
            periodStart: periodStart ?? null,
            autoRechargeEnabled: p.usageAutoRechargeEnabled ?? false,
        }
    },

    /**
     * Get usage breakdown by category for a date range.
     */
    async getBreakdown(params: {
        platformId: string
        startDate?: string
        endDate?: string
        groupBy?: 'category' | 'chatbot' | 'project'
    }): Promise<UsageBreakdown[]> {
        const { platformId, startDate, endDate, groupBy = 'category' } = params

        const qb = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb.andWhere('u.created <= :endDate', { endDate })

        let groupField: string
        switch (groupBy) {
            case 'chatbot': groupField = 'u."chatbotId"'; break
            case 'project': groupField = 'u."projectId"'; break
            default: groupField = 'u.category'; break
        }

        const results = await qb
            .select(groupField, 'category')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('SUM(u.units)', 'totalUnits')
            .addSelect('COUNT(*)', 'recordCount')
            .groupBy(groupField)
            .orderBy('SUM(u."costCents")', 'DESC')
            .getRawMany()

        return results.map(r => ({
            category: r.category ?? 'unknown',
            totalCostCents: parseInt(r.totalCostCents) || 0,
            totalUnits: parseFloat(r.totalUnits) || 0,
            recordCount: parseInt(r.recordCount) || 0,
        }))
    },

    /**
     * Get daily cost time series for charts.
     */
    async getDailyCosts(params: {
        platformId: string
        days?: number
    }): Promise<Array<{ date: string; costCents: number; category: string }>> {
        const { platformId, days = 30 } = params
        const since = new Date()
        since.setDate(since.getDate() - days)

        const results = await usageRecordRepo()
            .createQueryBuilder('u')
            .select('DATE(u.created)', 'date')
            .addSelect('u.category', 'category')
            .addSelect('SUM(u."costCents")', 'costCents')
            .where('u."platformId" = :platformId', { platformId })
            .andWhere('u.created >= :since', { since: since.toISOString() })
            .groupBy('DATE(u.created)')
            .addGroupBy('u.category')
            .orderBy('DATE(u.created)', 'ASC')
            .getRawMany()

        return results.map(r => ({
            date: r.date,
            category: r.category,
            costCents: parseInt(r.costCents) || 0,
        }))
    },

    /**
     * Get top agents by cost.
     */
    async getTopAgents(params: {
        platformId: string
        limit?: number
    }): Promise<Array<{ chatbotId: string; totalCostCents: number; recordCount: number }>> {
        const { platformId, limit = 10 } = params

        const results = await usageRecordRepo()
            .createQueryBuilder('u')
            .select('u."chatbotId"', 'chatbotId')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'recordCount')
            .where('u."platformId" = :platformId', { platformId })
            .andWhere('u."chatbotId" IS NOT NULL')
            .groupBy('u."chatbotId"')
            .orderBy('SUM(u."costCents")', 'DESC')
            .limit(limit)
            .getRawMany()

        return results.map(r => ({
            chatbotId: r.chatbotId,
            totalCostCents: parseInt(r.totalCostCents) || 0,
            recordCount: parseInt(r.recordCount) || 0,
        }))
    },

    /**
     * Get all usage rates (for billing dashboard display).
     */
    async getRates(): Promise<UsageRateSchema[]> {
        return usageRateRepo().find({ where: { isActive: true }, order: { category: 'ASC', subcategory: 'ASC' } })
    },

    /**
     * Get projected month-end spend based on trailing 7-day average.
     */
    async getProjectedSpend(platformId: string): Promise<number> {
        const sevenDaysAgo = new Date()
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

        const result = await usageRecordRepo()
            .createQueryBuilder('u')
            .select('SUM(u."costCents")', 'totalCents')
            .where('u."platformId" = :platformId', { platformId })
            .andWhere('u.created >= :since', { since: sevenDaysAgo.toISOString() })
            .getRawOne()

        const last7DaysCents = parseInt(result?.totalCents) || 0
        const dailyAverage = last7DaysCents / 7

        // Project to end of month
        const now = new Date()
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
        const daysRemaining = daysInMonth - now.getDate()

        const plan = await floBytePlanRepo().findOneBy({ platformId })
        const currentSpent = (plan as any)?.usageTotalSpentCents ?? 0

        return Math.round(currentSpent + (dailyAverage * daysRemaining))
    },

    /**
     * Check if a user is within their per-person monthly AI budget.
     * Returns { allowed, spentCents, budgetCents } or { allowed: true } if no budget is set.
     */
    async checkUserAiBudget(params: {
        userId: string
        platformId: string
        projectId: string
    }): Promise<{ allowed: boolean; spentCents: number; budgetCents: number | null }> {
        // Look up the user's project member to find their role
        const member = await projectMemberRepo().findOneBy({
            userId: params.userId,
            platformId: params.platformId,
            projectId: params.projectId,
        })
        if (isNil(member)) {
            return { allowed: true, spentCents: 0, budgetCents: null }
        }

        const role = await projectRoleRepo().findOneBy({ id: member.projectRoleId })
        if (isNil(role) || isNil((role as any).monthlyAiBudgetCents)) {
            return { allowed: true, spentCents: 0, budgetCents: null }
        }

        const budgetCents = (role as any).monthlyAiBudgetCents as number

        // Sum usage for this user in current month
        const monthStart = new Date()
        monthStart.setDate(1)
        monthStart.setHours(0, 0, 0, 0)

        const result = await usageRecordRepo()
            .createQueryBuilder('u')
            .select('COALESCE(SUM(u."costCents"), 0)', 'totalCents')
            .where('u."platformId" = :platformId', { platformId: params.platformId })
            .andWhere('u."positionId" = :userId', { userId: params.userId })
            .andWhere('u.category = :category', { category: 'ai_inference' })
            .andWhere('u.created >= :monthStart', { monthStart: monthStart.toISOString() })
            .getRawOne()

        const spentCents = parseInt(result?.totalCents) || 0
        const allowed = spentCents < budgetCents

        if (!allowed) {
            log.warn({
                userId: params.userId,
                projectId: params.projectId,
                spentCents,
                budgetCents,
            }, 'User exceeded monthly AI budget for their role')
        }

        return { allowed, spentCents, budgetCents }
    },
})
