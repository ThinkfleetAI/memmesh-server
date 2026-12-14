import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common'
import { ApId } from '../common/id-generator'
import { McpAuthConfig, McpProtocol } from '../agents/tools'

export const McpExternalServer = Type.Object({
    ...BaseModelSchema,
    mcpServerId: ApId,
    projectId: ApId,
    displayName: Type.String(),
    url: Type.String(),
    protocol: Type.Enum(McpProtocol),
    authConfig: McpAuthConfig,
    description: Type.Optional(Type.String()),
    enabled: Type.Boolean({ default: true }),
})

export type McpExternalServer = Static<typeof McpExternalServer>

export const AddMcpExternalServerRequest = Type.Object({
    displayName: Type.String(),
    url: Type.String(),
    protocol: Type.Enum(McpProtocol),
    authConfig: McpAuthConfig,
    description: Type.Optional(Type.String()),
})

export type AddMcpExternalServerRequest = Static<typeof AddMcpExternalServerRequest>

export const UpdateMcpExternalServerRequest = Type.Partial(Type.Object({
    displayName: Type.String(),
    url: Type.String(),
    protocol: Type.Enum(McpProtocol),
    authConfig: McpAuthConfig,
    description: Type.String(),
    enabled: Type.Boolean(),
}))

export type UpdateMcpExternalServerRequest = Static<typeof UpdateMcpExternalServerRequest>
