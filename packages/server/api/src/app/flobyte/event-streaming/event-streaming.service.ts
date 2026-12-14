import {
    FloByteEventDestination,
    FloByteEventDestinationScope,
    FloByteEventName,
    apId,
    ActivepiecesError,
    ErrorCode,
    isNil,
    SeekPage,
} from '@activepieces/shared'
import { rejectedPromiseHandler } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { FloByteEventDestinationEntity } from './event-destination.entity'
import { FloByteEvent, onFloByteEvent } from '../audit-logs/flobyte-event-bus'

export const floByteEventDestinationRepo = repoFactory<FloByteEventDestination>(FloByteEventDestinationEntity)

export const floByteEventStreamingService = {
    setup(log: FastifyBaseLogger): void {
        onFloByteEvent((event: FloByteEvent) => {
            rejectedPromiseHandler(this.trigger({ platformId: event.platformId, event }), log)
        })
    },

    async create({ platformId, url, events }: CreateParams): Promise<FloByteEventDestination> {
        return floByteEventDestinationRepo().save({
            id: apId(),
            platformId,
            url,
            events,
            scope: FloByteEventDestinationScope.PLATFORM,
        })
    },

    async update({ id, platformId, url, events }: UpdateParams): Promise<FloByteEventDestination> {
        const existing = await floByteEventDestinationRepo().findOneBy({ id, platformId })
        if (isNil(existing)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `event destination with id ${id} not found` },
            })
        }
        return floByteEventDestinationRepo().save({
            ...existing,
            ...(url !== undefined ? { url } : {}),
            ...(events !== undefined ? { events } : {}),
        })
    },

    async delete({ id, platformId }: DeleteParams): Promise<void> {
        await floByteEventDestinationRepo().delete({ id, platformId })
    },

    async list({ platformId, cursorRequest, limit }: ListParams): Promise<SeekPage<FloByteEventDestination>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: FloByteEventDestinationEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = floByteEventDestinationRepo()
            .createQueryBuilder('flobyte_event_destination')
            .where({ platformId, scope: FloByteEventDestinationScope.PLATFORM })
        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data, cursor)
    },

    async test({ url }: TestParams): Promise<void> {
        try {
            await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'test', timestamp: new Date().toISOString() }),
                signal: AbortSignal.timeout(5000),
            })
        }
        catch (e) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `Failed to reach webhook URL: ${(e as Error).message}` },
            })
        }
    },

    async trigger({ platformId, event }: TriggerParams): Promise<void> {
        const destinations = await floByteEventDestinationRepo().find({
            where: {
                platformId,
                scope: FloByteEventDestinationScope.PLATFORM,
            },
        })
        const matching = destinations.filter((d) => d.events.includes(event.name))
        const payload = JSON.stringify({
            event: event.name,
            platformId: event.platformId,
            userId: event.userId,
            userEmail: event.userEmail,
            data: event.data,
            timestamp: new Date().toISOString(),
        })
        await Promise.allSettled(
            matching.map((d) =>
                fetch(d.url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: payload,
                    signal: AbortSignal.timeout(10000),
                }).catch(() => {
                    // fire-and-forget; errors are swallowed per design
                }),
            ),
        )
    },
}

type CreateParams = {
    platformId: string
    url: string
    events: FloByteEventName[]
}

type UpdateParams = {
    id: string
    platformId: string
    url?: string
    events?: FloByteEventName[]
}

type DeleteParams = {
    id: string
    platformId: string
}

type ListParams = {
    platformId: string
    cursorRequest: string | null
    limit: number
}

type TestParams = {
    url: string
}

type TriggerParams = {
    platformId: string
    event: FloByteEvent
}
