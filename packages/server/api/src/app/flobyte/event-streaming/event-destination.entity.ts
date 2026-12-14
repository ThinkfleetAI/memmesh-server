import { FloByteEventDestination } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type FloByteEventDestinationSchema = FloByteEventDestination

export const FloByteEventDestinationEntity = new EntitySchema<FloByteEventDestinationSchema>({
    name: 'flobyte_event_destination',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        projectId: {
            type: String,
            nullable: true,
        },
        scope: {
            type: String,
            nullable: false,
        },
        events: {
            type: String,
            array: true,
            nullable: false,
        },
        url: {
            type: String,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_flobyte_event_destination_platform_scope',
            columns: ['platformId'],
            where: `scope = 'PLATFORM'`,
        },
        {
            name: 'idx_flobyte_event_destination_project_scope',
            columns: ['projectId'],
            where: `scope = 'PROJECT'`,
        },
    ],
})
