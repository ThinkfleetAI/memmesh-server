import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { ClawdbotChatIdentity } from '@activepieces/shared'

export const AgentChatIdentityEntity = new EntitySchema<ClawdbotChatIdentity>({
    name: 'clawdbot_chat_identity',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        displayName: {
            type: String,
            nullable: true,
        },
        userId: {
            type: String,
            nullable: true,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_chat_identity_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_chat_identity_user_id',
            columns: ['userId'],
        },
    ],
})
