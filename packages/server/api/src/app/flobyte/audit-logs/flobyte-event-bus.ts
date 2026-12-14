import { EventEmitter } from 'events'
import { FloByteEventName } from '@activepieces/shared'

export type FloByteEvent = {
    name: FloByteEventName
    platformId: string
    userId?: string
    userEmail?: string
    projectId?: string
    projectDisplayName?: string
    data?: object
    ip?: string
}

export const floByteEventBus = new EventEmitter()

export function emitFloByteEvent(event: FloByteEvent): void {
    floByteEventBus.emit('event', event)
}

export function onFloByteEvent(handler: (e: FloByteEvent) => void): () => void {
    floByteEventBus.on('event', handler)
    return () => floByteEventBus.off('event', handler)
}
