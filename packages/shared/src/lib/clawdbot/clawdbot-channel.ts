import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum ChannelType {
    WHATSAPP = 'whatsapp',
    TELEGRAM = 'telegram',
    DISCORD = 'discord',
    SLACK = 'slack',
    TEAMS = 'teams',
    SMS = 'sms',
    EMAIL = 'email',
    WEBCHAT = 'webchat',
    VOICE = 'voice',
}

export const ClawdbotChannel = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    channelType: Type.Enum(ChannelType),
    accountId: Nullable(Type.String()),
    isActive: Type.Boolean(),
    config: Nullable(Type.Unknown()),
    credentials: Nullable(Type.String()),
    appConnectionId: Type.Optional(Nullable(Type.String())),
    lastConnected: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
    webhookSecret: Type.Optional(Nullable(Type.String())),
    platformIdentifier: Type.Optional(Nullable(Type.String())),
})
export type ClawdbotChannel = Static<typeof ClawdbotChannel>

export const CreateChannelRequest = Type.Object({
    channelType: Type.Enum(ChannelType),
    accountId: Type.Optional(Type.String()),
    config: Type.Optional(Type.Unknown()),
    credentials: Type.Optional(Type.String()),
    appConnectionId: Type.Optional(Type.String()),
})
export type CreateChannelRequest = Static<typeof CreateChannelRequest>

export const UpdateChannelRequest = Type.Partial(Type.Object({
    isActive: Type.Boolean(),
    config: Type.Unknown(),
    credentials: Nullable(Type.String()),
    accountId: Nullable(Type.String()),
    appConnectionId: Nullable(Type.String()),
}))
export type UpdateChannelRequest = Static<typeof UpdateChannelRequest>

// ── Channel Runtime Types ──

export const CHANNEL_TEXT_LIMITS: Record<ChannelType, number> = {
    [ChannelType.SLACK]: 4000,
    [ChannelType.DISCORD]: 2000,
    [ChannelType.TELEGRAM]: 4096,
    [ChannelType.WHATSAPP]: 4096,
    [ChannelType.TEAMS]: 28000,
    [ChannelType.SMS]: 1600,
    [ChannelType.EMAIL]: 100000,
    [ChannelType.WEBCHAT]: 100000,
    [ChannelType.VOICE]: 4000, // ~30 seconds of natural speech
}

export const ChannelInboundEvent = Type.Object({
    channelType: Type.Enum(ChannelType),
    channelId: Type.String(),
    chatbotId: Type.String(),
    projectId: Type.String(),
    platformId: Type.String(),
    senderId: Type.String(),
    senderName: Type.String(),
    senderUsername: Type.Optional(Type.String()),
    text: Type.String(),
    mediaUrls: Type.Optional(Type.Array(Type.String())),
    threadId: Type.Optional(Type.String()),
    replyToMessageId: Type.Optional(Type.String()),
    rawEvent: Type.Unknown(),
    timestamp: Type.String(),
})
export type ChannelInboundEvent = Static<typeof ChannelInboundEvent>

export const ChannelOutboundRequest = Type.Object({
    channelType: Type.Enum(ChannelType),
    channelId: Type.String(),
    chatbotId: Type.String(),
    projectId: Type.String(),
    recipientId: Type.String(),
    text: Type.String(),
    mediaUrls: Type.Optional(Type.Array(Type.String())),
    threadId: Type.Optional(Type.String()),
    chunkIndex: Type.Number(),
    totalChunks: Type.Number(),
})
export type ChannelOutboundRequest = Static<typeof ChannelOutboundRequest>

export enum ChannelMessageRole {
    USER = 'user',
    ASSISTANT = 'assistant',
    SYSTEM = 'system',
}

export const ChannelMessage = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    chatbotId: ApId,
    channelId: Nullable(Type.String()),
    sessionId: Type.String(),
    senderId: Nullable(Type.String()),
    role: Type.Enum(ChannelMessageRole),
    content: Type.String(),
    mediaUrls: Nullable(Type.Array(Type.String())),
    threadId: Nullable(Type.String()),
    platformMessageId: Nullable(Type.String()),
    tokenEstimate: Nullable(Type.Number()),
    metadata: Nullable(Type.Unknown()),
})
export type ChannelMessage = Static<typeof ChannelMessage>
