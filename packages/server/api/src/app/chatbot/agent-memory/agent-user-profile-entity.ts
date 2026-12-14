import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { UserProfile } from '@activepieces/shared'

export type AgentUserProfileSchema = {
    id: string
    created: string
    updated: string
    chatIdentityId: string
    projectId: string
    platformId: string
    profile: UserProfile
    profileVersion: number
    lastUpdatedFromSessionId: string | null
}

export const AgentUserProfileEntity = new EntitySchema<AgentUserProfileSchema>({
    name: 'agent_user_profile',
    columns: {
        ...BaseColumnSchemaPart,
        chatIdentityId: {
            ...ApIdSchema,
            nullable: false,
        },
        projectId: {
            ...ApIdSchema,
            nullable: false,
        },
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        profile: {
            type: 'jsonb',
            nullable: false,
            default: '\'{}\'',
        },
        profileVersion: {
            type: Number,
            nullable: false,
            default: 1,
        },
        lastUpdatedFromSessionId: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_user_profile_chat_identity',
            columns: ['chatIdentityId'],
        },
        {
            name: 'idx_user_profile_project',
            columns: ['projectId'],
        },
        {
            name: 'idx_user_profile_identity_project',
            columns: ['chatIdentityId', 'projectId'],
            unique: true,
        },
    ],
})
