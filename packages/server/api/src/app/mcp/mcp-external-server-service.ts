import {
    AddMcpExternalServerRequest,
    apId,
    McpExternalServer,
    UpdateMcpExternalServerRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { McpExternalServerEntity } from './mcp-external-server-entity'

export const mcpExternalServerRepository = repoFactory(McpExternalServerEntity)

export const mcpExternalServerService = (_log: FastifyBaseLogger) => ({
    async list(mcpServerId: string): Promise<McpExternalServer[]> {
        return mcpExternalServerRepository().findBy({ mcpServerId })
    },

    async getById(id: string): Promise<McpExternalServer | null> {
        return mcpExternalServerRepository().findOneBy({ id })
    },

    async add({
        mcpServerId,
        projectId,
        request,
    }: AddParams): Promise<McpExternalServer> {
        const externalServer = mcpExternalServerRepository().create({
            id: apId(),
            mcpServerId,
            projectId,
            displayName: request.displayName,
            url: request.url,
            protocol: request.protocol,
            authConfig: request.authConfig,
            description: request.description,
            enabled: true,
        })
        return mcpExternalServerRepository().save(externalServer)
    },

    async update({
        id,
        request,
    }: UpdateParams): Promise<McpExternalServer> {
        const existing = await mcpExternalServerRepository().findOneByOrFail({ id })
        const updated = {
            ...existing,
            ...(request.displayName !== undefined && { displayName: request.displayName }),
            ...(request.url !== undefined && { url: request.url }),
            ...(request.protocol !== undefined && { protocol: request.protocol }),
            ...(request.authConfig !== undefined && { authConfig: request.authConfig }),
            ...(request.description !== undefined && { description: request.description }),
        }
        return mcpExternalServerRepository().save(updated)
    },

    async remove(id: string): Promise<void> {
        await mcpExternalServerRepository().delete({ id })
    },
})

type AddParams = {
    mcpServerId: string
    projectId: string
    request: AddMcpExternalServerRequest
}

type UpdateParams = {
    id: string
    request: UpdateMcpExternalServerRequest
}
