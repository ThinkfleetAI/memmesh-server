import { AuditEvent } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type FloByteAuditEventSchema = AuditEvent

export const FloByteAuditEventEntity = new EntitySchema<FloByteAuditEventSchema>({
    name: 'flobyte_audit_event',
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
        userId: {
            type: String,
            nullable: true,
        },
        userEmail: {
            type: String,
            nullable: true,
        },
        projectDisplayName: {
            type: String,
            nullable: true,
        },
        action: {
            type: String,
            nullable: false,
        },
        data: {
            type: 'jsonb',
            nullable: true,
        },
        ip: {
            type: String,
            nullable: true,
        },
        signature: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_flobyte_audit_event_platform_action',
            columns: ['platformId', 'action'],
        },
        {
            name: 'idx_flobyte_audit_event_platform_user_action',
            columns: ['platformId', 'userId', 'action'],
        },
    ],
})
