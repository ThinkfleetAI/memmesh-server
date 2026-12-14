import { McpExternalServer, McpServer } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type McpExternalServerWithRelations = McpExternalServer & {
    mcpServer: McpServer
}

export const McpExternalServerEntity = new EntitySchema<McpExternalServerWithRelations>({
    name: 'mcp_external_server',
    columns: {
        ...BaseColumnSchemaPart,
        mcpServerId: ApIdSchema,
        projectId: ApIdSchema,
        displayName: {
            type: String,
            nullable: false,
        },
        url: {
            type: String,
            nullable: false,
        },
        protocol: {
            type: String,
            nullable: false,
        },
        authConfig: {
            type: 'jsonb',
            nullable: false,
        },
        description: {
            type: String,
            nullable: true,
        },
        enabled: {
            type: Boolean,
            default: true,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_mcp_external_server_mcp_server_id',
            columns: ['mcpServerId'],
        },
        {
            name: 'idx_mcp_external_server_project_id',
            columns: ['projectId'],
        },
    ],
    relations: {
        mcpServer: {
            type: 'many-to-one',
            target: 'mcp_server',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'mcpServerId',
                referencedColumnName: 'id',
            },
        },
    },
})
