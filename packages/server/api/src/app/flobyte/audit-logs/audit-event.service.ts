import { AuditEvent, apId, isNil, SeekPage } from '@activepieces/shared'
import { AppSystemProp, rejectedPromiseHandler } from '@activepieces/server-shared'
import { system } from '../../helper/system/system'
import { FastifyBaseLogger } from 'fastify'
import { In, LessThan } from 'typeorm'
import { createHmac } from 'crypto'
import { repoFactory } from '../../core/db/repo-factory'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { FloByteAuditEventEntity } from './audit-event.entity'
import { onFloByteEvent, FloByteEvent } from './flobyte-event-bus'

export const floByteAuditEventRepo = repoFactory<AuditEvent>(FloByteAuditEventEntity)

function computeSignature(event: FloByteEvent, timestamp: string): string | undefined {
    const signingKey = system.get(AppSystemProp.AUDIT_SIGNING_KEY)
    if (!signingKey) {
        return undefined
    }
    const payload = JSON.stringify({
        action: event.name,
        platformId: event.platformId,
        userId: event.userId,
        data: event.data,
        timestamp,
    })
    return createHmac('sha256', signingKey).update(payload).digest('hex')
}

export const floByteAuditEventService = {
    setup(): void {
        onFloByteEvent((event: FloByteEvent) => {
            const now = new Date().toISOString()
            const signature = computeSignature(event, now)
            rejectedPromiseHandler(
                floByteAuditEventRepo().save({
                    id: apId(),
                    platformId: event.platformId,
                    userId: event.userId,
                    userEmail: event.userEmail,
                    projectId: event.projectId,
                    projectDisplayName: event.projectDisplayName,
                    action: event.name,
                    data: event.data,
                    ip: event.ip,
                    signature: signature ?? undefined,
                }),
                console as unknown as FastifyBaseLogger,
            )
        })

        const retentionDays = system.get(AppSystemProp.AUDIT_RETENTION_DAYS)
        if (retentionDays) {
            const days = parseInt(retentionDays, 10)
            if (!isNaN(days) && days > 0) {
                setInterval(() => {
                    rejectedPromiseHandler(
                        floByteAuditEventService.purgeOlderThan(days),
                        console as unknown as FastifyBaseLogger,
                    )
                }, 24 * 60 * 60 * 1000)
            }
        }
    },

    async list({ platformId, cursorRequest, limit, userId, action, projectId, createdBefore, createdAfter }: ListParams): Promise<SeekPage<AuditEvent>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: FloByteAuditEventEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = floByteAuditEventRepo()
            .createQueryBuilder('flobyte_audit_event')
            .where({ platformId })

        if (!isNil(userId)) {
            queryBuilder.andWhere({ userId })
        }
        if (!isNil(action) && action.length > 0) {
            queryBuilder.andWhere({ action: In(action) })
        }
        if (!isNil(projectId)) {
            queryBuilder.andWhere({ projectId })
        }
        if (createdAfter) {
            queryBuilder.andWhere('flobyte_audit_event.created >= :createdAfter', { createdAfter })
        }
        if (createdBefore) {
            queryBuilder.andWhere('flobyte_audit_event.created <= :createdBefore', { createdBefore })
        }

        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data, cursor)
    },

    async exportCsv({ platformId, userId, action, projectId, createdBefore, createdAfter }: ExportCsvParams): Promise<string> {
        const queryBuilder = floByteAuditEventRepo()
            .createQueryBuilder('flobyte_audit_event')
            .where({ platformId })
            .orderBy('flobyte_audit_event.created', 'DESC')

        if (!isNil(userId)) {
            queryBuilder.andWhere({ userId })
        }
        if (!isNil(action) && action.length > 0) {
            queryBuilder.andWhere({ action: In(action) })
        }
        if (!isNil(projectId)) {
            queryBuilder.andWhere({ projectId })
        }
        if (createdAfter) {
            queryBuilder.andWhere('flobyte_audit_event.created >= :createdAfter', { createdAfter })
        }
        if (createdBefore) {
            queryBuilder.andWhere('flobyte_audit_event.created <= :createdBefore', { createdBefore })
        }

        const events = await queryBuilder.getMany()

        const header = 'timestamp,action,userId,userEmail,projectId,projectDisplayName,ip,data'
        const rows = events.map((e) => {
            const escapeCsv = (val: string | undefined | null): string => {
                if (isNil(val)) return ''
                const str = String(val)
                if (str.includes(',') || str.includes('"') || str.includes('\n')) {
                    return `"${str.replace(/"/g, '""')}"`
                }
                return str
            }
            return [
                escapeCsv(e.created),
                escapeCsv(e.action),
                escapeCsv(e.userId),
                escapeCsv(e.userEmail),
                escapeCsv(e.projectId),
                escapeCsv(e.projectDisplayName),
                escapeCsv(e.ip),
                escapeCsv(e.data ? JSON.stringify(e.data) : undefined),
            ].join(',')
        })

        return [header, ...rows].join('\n')
    },

    async purgeOlderThan(days: number): Promise<void> {
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - days)
        await floByteAuditEventRepo().delete({
            created: LessThan(cutoff.toISOString()),
        })
    },
}

type ExportCsvParams = {
    platformId: string
    userId?: string
    action?: string[]
    projectId?: string
    createdBefore?: string
    createdAfter?: string
}

type ListParams = {
    platformId: string
    cursorRequest: string | null
    limit: number
    userId?: string
    action?: string[]
    projectId?: string
    createdBefore?: string
    createdAfter?: string
}
