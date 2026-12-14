import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { ClawdbotChatIdentity, ClawdbotChatIdentityLink } from '@activepieces/shared'

type ClawdbotChatIdentityLinkWithRelations = ClawdbotChatIdentityLink & {
    chatIdentity?: ClawdbotChatIdentity
}

export const AgentChatIdentityLinkEntity = new EntitySchema<ClawdbotChatIdentityLinkWithRelations>({
    name: 'clawdbot_chat_identity_link',
    columns: {
        ...BaseColumnSchemaPart,
        chatIdentityId: ApIdSchema,
        channelType: {
            type: String,
            nullable: false,
        },
        platformUserId: {
            type: String,
            nullable: false,
        },
        displayName: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_identity_link_identity_id',
            columns: ['chatIdentityId'],
        },
        {
            name: 'uq_identity_link_channel_user',
            columns: ['channelType', 'platformUserId'],
            unique: true,
        },
    ],
    relations: {
        chatIdentity: {
            type: 'many-to-one',
            target: 'clawdbot_chat_identity',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'chatIdentityId',
                referencedColumnName: 'id',
            },
        },
    },
})
