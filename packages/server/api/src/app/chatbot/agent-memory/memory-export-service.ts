import { fileCompressor } from '@activepieces/server-shared'
import { apId, FileCompression, FileType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../../database/database-connection'
import { fileService } from '../../file/file.service'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import {
    MemoryExportEntity,
    MemoryExportFormat,
    MemoryExportRow,
} from './memory-export-entity'

const PAGE_SIZE = 1000

// Columns callers may filter the export by. Whitelisted so a filter object can
// never inject SQL — anything not in here is ignored.
const FILTERABLE_COLUMNS = ['scope', 'status', 'type', 'brainId'] as const

export type CreateExportParams = {
    platformId: string
    projectId: string
    format: MemoryExportFormat
    filters?: Record<string, unknown>
    requestedByUserId?: string | null
}

function exportRepo() {
    return databaseConnection().getRepository(MemoryExportEntity)
}

export const memoryExportService = (log: FastifyBaseLogger) => ({
    async create(params: CreateExportParams): Promise<MemoryExportRow> {
        const now = dayjs().toISOString()
        const row: MemoryExportRow = {
            id: apId(),
            created: now,
            updated: now,
            platformId: params.platformId,
            projectId: params.projectId,
            status: 'queued',
            format: params.format,
            filters: params.filters ?? null,
            fileId: null,
            memoryCount: null,
            sizeBytes: null,
            error: null,
            requestedByUserId: params.requestedByUserId ?? null,
            completed: null,
        }
        await exportRepo().save(row)

        await systemJobsSchedule(log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_EXPORT_RUN,
                data: {
                    exportId: row.id,
                    projectId: params.projectId,
                    platformId: params.platformId,
                },
            },
            schedule: { type: 'one-time', date: dayjs() },
        })

        return row
    },

    async list(projectId: string, limit = 50): Promise<MemoryExportRow[]> {
        return exportRepo().find({
            where: { projectId },
            order: { created: 'DESC' },
            take: limit,
        })
    },

    async get(projectId: string, id: string): Promise<MemoryExportRow | null> {
        return exportRepo().findOneBy({ projectId, id })
    },

    // The MEMORY_EXPORT_RUN handler body. Pages the project's memory items,
    // serializes them in the requested format, gzips the result into the file
    // store, and records the artifact + counts on the export row. Failures are
    // captured on the row (status=failed, error) rather than thrown, so the UI
    // can surface them.
    async run(exportId: string, projectId: string, platformId: string): Promise<void> {
        const repo = exportRepo()
        const row = await repo.findOneBy({ id: exportId, projectId })
        if (!row) {
            log.warn({ exportId, projectId }, 'memory-export: row vanished before run')
            return
        }

        await repo.update({ id: exportId }, { status: 'running' })

        try {
            const ds = databaseConnection()

            // Build a parameterized WHERE from the whitelisted filters.
            const sqlParams: unknown[] = [projectId]
            let where = 't."projectId" = $1'
            const filters = (row.filters ?? {}) as Record<string, unknown>
            for (const col of FILTERABLE_COLUMNS) {
                const val = filters[col]
                if (typeof val === 'string' && val.length > 0) {
                    sqlParams.push(val)
                    where += ` AND t."${col}" = $${sqlParams.length}`
                }
            }

            const items: unknown[] = []
            let offset = 0
            for (;;) {
                const rows: { row: unknown }[] = await ds.query(
                    `SELECT to_jsonb(t) - 'embedding' AS row
                       FROM "clawdbot_memory_item" t
                      WHERE ${where}
                      ORDER BY t."created" ASC
                      LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
                    sqlParams,
                )
                if (rows.length === 0) break
                for (const r of rows) items.push(r.row)
                offset += rows.length
                if (rows.length < PAGE_SIZE) break
            }

            const serialized = serialize(items, row.format)
            const raw = Buffer.from(serialized, 'utf8')
            const compressed = await fileCompressor.compress({
                data: raw,
                compression: FileCompression.GZIP,
            })

            const file = await fileService(log).save({
                data: compressed,
                size: compressed.length,
                type: FileType.MEMORY_EXPORT,
                compression: FileCompression.GZIP,
                projectId,
                platformId,
                fileName: `memory-export-${projectId}-${exportId}.${row.format}`,
                metadata: {
                    format: row.format,
                    memoryCount: String(items.length),
                },
            })

            await repo.update(
                { id: exportId },
                {
                    status: 'completed',
                    fileId: file.id,
                    memoryCount: items.length,
                    sizeBytes: raw.length,
                    completed: dayjs().toISOString(),
                    error: null,
                },
            )
            log.info(
                { exportId, projectId, memoryCount: items.length },
                'memory-export: completed',
            )
        }
        catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            log.error({ err, exportId, projectId }, 'memory-export: failed')
            await repo.update(
                { id: exportId },
                { status: 'failed', error: message.slice(0, 2000) },
            )
        }
    },
})

function serialize(items: unknown[], format: MemoryExportFormat): string {
    switch (format) {
        case 'jsonl':
            return items.map((i) => JSON.stringify(i)).join('\n')
        case 'csv':
            return toCsv(items)
        case 'json':
        default:
            return JSON.stringify(items, null, 2)
    }
}

// Flat CSV over the union of top-level keys (first-seen order). Non-scalar
// values are JSON-stringified into their cell so nothing is silently dropped.
function toCsv(items: unknown[]): string {
    const records = items.filter(
        (i): i is Record<string, unknown> => i != null && typeof i === 'object',
    )
    if (records.length === 0) return ''

    const columns: string[] = []
    const seen = new Set<string>()
    for (const rec of records) {
        for (const key of Object.keys(rec)) {
            if (!seen.has(key)) {
                seen.add(key)
                columns.push(key)
            }
        }
    }

    const cell = (value: unknown): string => {
        if (value == null) return ''
        const str =
            typeof value === 'object' ? JSON.stringify(value) : String(value)
        // RFC-4180 quoting: wrap and double any embedded quotes.
        return `"${str.replace(/"/g, '""')}"`
    }

    const header = columns.map(cell).join(',')
    const lines = records.map((rec) =>
        columns.map((col) => cell(rec[col])).join(','),
    )
    return [header, ...lines].join('\n')
}
