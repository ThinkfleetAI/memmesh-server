import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../../database/database-common'

export type MemoryExportStatus = 'queued' | 'running' | 'completed' | 'failed'
export type MemoryExportFormat = 'json' | 'jsonl' | 'csv'

export type MemoryExportRow = {
    id: string
    created: string
    updated: string
    platformId: string
    projectId: string
    status: MemoryExportStatus
    format: MemoryExportFormat
    // Optional list filters captured at request time (scope/type/status/brainId),
    // so a re-run or an audit can see exactly what was exported.
    filters: Record<string, unknown> | null
    // Artifact reference into the `file` table once the run completes.
    fileId: string | null
    memoryCount: number | null
    sizeBytes: number | null
    error: string | null
    requestedByUserId: string | null
    completed: string | null
}

export const MemoryExportEntity = new EntitySchema<MemoryExportRow>({
    name: 'memory_export',
    columns: {
        id: { ...ApIdSchema, primary: true },
        created: { type: 'timestamp with time zone', createDate: true },
        updated: { type: 'timestamp with time zone', updateDate: true },
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        status: { type: String, length: 16, nullable: false, default: 'queued' },
        format: { type: String, length: 8, nullable: false, default: 'json' },
        filters: { type: 'jsonb', nullable: true },
        fileId: { ...ApIdSchema, nullable: true },
        memoryCount: { type: Number, nullable: true },
        sizeBytes: { type: Number, nullable: true },
        error: { type: 'text', nullable: true },
        requestedByUserId: { ...ApIdSchema, nullable: true },
        completed: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_memory_export_project_created', columns: ['projectId', 'created'] },
        { name: 'idx_memory_export_platform_created', columns: ['platformId', 'created'] },
    ],
})
