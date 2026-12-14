import { BrainConnectorSource } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

/**
 * `brain_connector_source` — a live brain's declarative http|mcp sources
 * (design-doc §11.4). `spec` holds the ConnectorSource config; `connectionId`
 * refs the app_connection credential; refresh columns track incremental pulls.
 */
export const BrainConnectorSourceEntity = new EntitySchema<BrainConnectorSource>({
    name: 'brain_connector_source',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        brainId: ApIdSchema,
        name: { type: String, nullable: false },
        sourceType: { type: String, nullable: false },
        spec: { type: 'jsonb', nullable: false },
        connectionId: { type: String, nullable: true },
        status: { type: String, nullable: false, default: 'active' },
        lastRefreshAt: { type: 'timestamp with time zone', nullable: true },
        lastCursor: { type: String, nullable: true },
        lastError: { type: String, nullable: true },
    },
    indices: [
        {
            name: 'idx_brain_connector_source_brain',
            columns: ['brainId'],
        },
    ],
})
