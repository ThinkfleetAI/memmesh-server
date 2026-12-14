import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export const McpPieceTool = Type.Object({
    ...BaseModelSchema,
    mcpServerId: ApId,
    projectId: ApId,
    pieceName: Type.String(),
    pieceVersion: Type.String(),
    actionName: Type.String(),
    connectionId: Nullable(Type.String()),
    shadowFlowId: Nullable(Type.String()),
    allowRuntimeCredentials: Type.Boolean({ default: false }),
    displayName: Type.Optional(Type.String()),
})

export type McpPieceTool = Static<typeof McpPieceTool>

export const AddMcpPieceToolRequest = Type.Object({
    pieceName: Type.String(),
    pieceVersion: Type.String(),
    actionName: Type.String(),
    connectionId: Type.Optional(Type.String()),
    allowRuntimeCredentials: Type.Optional(Type.Boolean()),
    displayName: Type.Optional(Type.String()),
})

export type AddMcpPieceToolRequest = Static<typeof AddMcpPieceToolRequest>

export const UpdateMcpPieceToolRequest = Type.Partial(AddMcpPieceToolRequest)

export type UpdateMcpPieceToolRequest = Static<typeof UpdateMcpPieceToolRequest>

export const BatchAddMcpPieceToolRequest = Type.Object({
    pieceName: Type.String(),
    pieceVersion: Type.String(),
    connectionId: Type.Optional(Type.String()),
})

export type BatchAddMcpPieceToolRequest = Static<typeof BatchAddMcpPieceToolRequest>
