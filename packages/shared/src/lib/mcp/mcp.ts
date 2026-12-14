import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common'
import { ApId } from '../common/id-generator'
import { McpExternalServer } from './mcp-external-server'

export type McpId = ApId

export enum McpServerStatus {
    ENABLED = 'ENABLED',
    DISABLED = 'DISABLED',
}

export const McpServer = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    status: Type.Enum(McpServerStatus),
    token: ApId,
})

export const PopulatedMcpServer = Type.Composite([McpServer, Type.Object({
    externalServers: Type.Array(McpExternalServer),
})])
export type PopulatedMcpServer = Static<typeof PopulatedMcpServer>

export type McpServer = Static<typeof McpServer>


export const UpdateMcpServerRequest = Type.Object({
    status: Type.Enum(McpServerStatus),
})

export type UpdateMcpServerRequest = Static<typeof UpdateMcpServerRequest>
