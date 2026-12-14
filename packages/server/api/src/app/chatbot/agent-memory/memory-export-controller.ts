import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    FileType,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { fileService } from '../../file/file.service'
import { MemoryFeature } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'
import { memoryExportService } from './memory-export-service'

/**
 * Self-serve bulk memory export.
 *
 *   POST /                create an export job (202 Accepted) → runs async
 *   GET  /                list this project's exports (newest first)
 *   GET  /:id             one export's status
 *   GET  /:id/download    stream the finished artifact
 *
 * Entitlement: reuses `memory.compliance` — the same gate as the per-subject
 * DSR export; a whole-corpus export is a natural extension of it.
 */

const CONTENT_TYPE: Record<string, string> = {
    json: 'application/json',
    jsonl: 'application/x-ndjson',
    csv: 'text/csv',
}

export const memoryExportController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/', CreateExportRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        await memoryQuotaService(req.log).assertEntitled(platformId, MemoryFeature.COMPLIANCE)
        const row = await memoryExportService(req.log).create({
            platformId,
            projectId: req.params.projectId,
            format: req.body.format,
            filters: req.body.filters,
            requestedByUserId:
                req.principal.type === PrincipalType.USER ? req.principal.id : null,
        })
        return reply.status(StatusCodes.ACCEPTED).send(row)
    })

    app.get('/', ListExportsRoute, async (req) => {
        return memoryExportService(req.log).list(req.params.projectId, req.query.limit)
    })

    app.get('/:id', GetExportRoute, async (req, reply) => {
        const row = await memoryExportService(req.log).get(
            req.params.projectId,
            req.params.id,
        )
        if (!row) {
            return reply.status(StatusCodes.NOT_FOUND).send({ message: 'Export not found' })
        }
        return row
    })

    app.get('/:id/download', GetExportRoute, async (req, reply) => {
        const row = await memoryExportService(req.log).get(
            req.params.projectId,
            req.params.id,
        )
        if (!row) {
            return reply.status(StatusCodes.NOT_FOUND).send({ message: 'Export not found' })
        }
        if (row.status !== 'completed' || !row.fileId) {
            return reply
                .status(StatusCodes.CONFLICT)
                .send({ message: `Export is ${row.status}; not ready to download` })
        }
        const { data } = await fileService(req.log).getDataOrThrow({
            projectId: req.params.projectId,
            fileId: row.fileId,
            type: FileType.MEMORY_EXPORT,
        })
        return reply
            .header(
                'Content-Disposition',
                `attachment; filename="memory-export-${row.id}.${row.format}"`,
            )
            .type(CONTENT_TYPE[row.format] ?? 'application/octet-stream')
            .status(StatusCodes.OK)
            .send(data)
    })
}

const WriteSecurity = {
    security: securityAccess.project(
        [PrincipalType.USER, PrincipalType.SERVICE],
        Permission.WRITE_MEMORY,
        { type: ProjectResourceType.PARAM },
    ),
}

const ReadSecurity = {
    security: securityAccess.project(
        [PrincipalType.USER, PrincipalType.SERVICE],
        Permission.READ_MEMORY,
        { type: ProjectResourceType.PARAM },
    ),
}

const CreateExportRoute = {
    config: WriteSecurity,
    schema: {
        tags: ['memory-exports'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description:
            'Start an asynchronous bulk export of this project\'s memory corpus. Returns 202 with the export row; poll GET /:id until status is `completed`, then GET /:id/download.',
        body: Type.Object({
            format: Type.Union([
                Type.Literal('json'),
                Type.Literal('jsonl'),
                Type.Literal('csv'),
            ]),
            filters: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        }),
    },
}

const ListExportsRoute = {
    config: ReadSecurity,
    schema: {
        tags: ['memory-exports'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: Type.Object({
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
        }),
    },
}

const GetExportRoute = {
    config: ReadSecurity,
    schema: {
        tags: ['memory-exports'],
        params: Type.Object({ projectId: ApId, id: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}
