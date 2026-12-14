import { LagoHttp } from './lago-http'
import { UsageEventRequest } from './types'

export const eventsService = (http: LagoHttp) => ({
    /**
     * Report a single usage event. Lago is idempotent by `transaction_id` —
     * callers should pass a stable per-event ID (e.g. `${callId}-${attempt}`).
     */
    async report(req: UsageEventRequest): Promise<void> {
        await http.post('/events', { event: req })
    },

    /**
     * Report a batch of events (up to 100 per call per Lago docs).
     * Recommended for high-throughput pipelines instead of per-event POST.
     */
    async reportBatch(events: UsageEventRequest[]): Promise<void> {
        if (events.length === 0) return
        if (events.length > 100) {
            throw new Error('Lago batch event limit is 100; chunk before calling')
        }
        await http.post('/events/batch', { events })
    },
})

export type EventsService = ReturnType<typeof eventsService>
