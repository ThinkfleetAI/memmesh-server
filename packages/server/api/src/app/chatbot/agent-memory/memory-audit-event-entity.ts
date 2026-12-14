import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../../database/database-common'

export type MemoryAuditEventRow = {
    id: string
    created: string
    platformId: string
    projectId: string | null
    actor: string
    eventType: string
    query: string | null
    scope: string | null
    memoryIds: string | null
    resultCount: number
    metadata: Record<string, unknown> | null
}

export const MemoryAuditEventEntity = new EntitySchema<MemoryAuditEventRow>({
    name: 'memory_audit_event',
    columns: {
        id: { ...ApIdSchema, primary: true },
        created: { type: 'timestamp with time zone', createDate: true },
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: true },
        actor: { type: String, length: 128, nullable: false },
        eventType: { type: String, length: 32, nullable: false },
        query: { type: 'text', nullable: true },
        scope: { type: String, nullable: true },
        memoryIds: { type: 'text', nullable: true },
        resultCount: { type: Number, nullable: false, default: 0 },
        metadata: { type: 'jsonb', nullable: true },
    },
    indices: [
        { name: 'idx_memory_audit_platform_created', columns: ['platformId', 'created'] },
        { name: 'idx_memory_audit_project_created', columns: ['projectId', 'created'] },
        { name: 'idx_memory_audit_actor', columns: ['platformId', 'actor', 'created'] },
        { name: 'idx_memory_audit_event_type', columns: ['platformId', 'eventType', 'created'] },
    ],
})
