import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum PhoneNumberStatus {
    ACTIVE = 'ACTIVE',
    RELEASING = 'RELEASING',
    RELEASED = 'RELEASED',
    FAILED = 'FAILED',
}

export enum PhoneNumberCapability {
    SMS = 'SMS',
    VOICE = 'VOICE',
    MMS = 'MMS',
}

export const PhoneNumber = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    twilioSid: Type.String(),
    twilioSubaccountSid: Type.String(),
    phoneNumber: Type.String(),
    friendlyName: Type.String(),
    capabilities: Type.Array(Type.Enum(PhoneNumberCapability)),
    status: Type.Enum(PhoneNumberStatus),
    monthlyPrice: Type.String(),
    assignedChatbotId: Nullable(ApId),
    country: Type.String(),
    locality: Nullable(Type.String()),
    // Per-channel agent bindings (Retell-style). Each slot picks a chatbot/agent that
    // owns its own voice + LLM + prompt + tools. The agent is the full unit of routing.
    inboundCallAgentId: Nullable(ApId),
    outboundCallAgentId: Nullable(ApId),
    inboundSmsAgentId: Nullable(ApId),
    outboundSmsAgentId: Nullable(ApId),
    // Country filters per direction (empty array = no filter = all countries allowed)
    allowedInboundCountries: Type.Array(Type.String()),
    allowedOutboundCountries: Type.Array(Type.String()),
})
export type PhoneNumber = Static<typeof PhoneNumber>

export const UpdatePhoneNumberBindingsRequest = Type.Object({
    inboundCallAgentId: Type.Optional(Nullable(ApId)),
    outboundCallAgentId: Type.Optional(Nullable(ApId)),
    inboundSmsAgentId: Type.Optional(Nullable(ApId)),
    outboundSmsAgentId: Type.Optional(Nullable(ApId)),
    allowedInboundCountries: Type.Optional(Type.Array(Type.String())),
    allowedOutboundCountries: Type.Optional(Type.Array(Type.String())),
})
export type UpdatePhoneNumberBindingsRequest = Static<typeof UpdatePhoneNumberBindingsRequest>

export const SearchAvailableNumbersRequest = Type.Object({
    country: Type.String({ default: 'US' }),
    areaCode: Type.Optional(Type.String()),
    contains: Type.Optional(Type.String()),
    capabilities: Type.Optional(Type.Array(Type.Enum(PhoneNumberCapability))),
    limit: Type.Optional(Type.Number({ default: 20 })),
})
export type SearchAvailableNumbersRequest = Static<typeof SearchAvailableNumbersRequest>

export const AvailableNumber = Type.Object({
    phoneNumber: Type.String(),
    friendlyName: Type.String(),
    locality: Nullable(Type.String()),
    region: Nullable(Type.String()),
    country: Type.String(),
    capabilities: Type.Array(Type.Enum(PhoneNumberCapability)),
    monthlyPrice: Type.String(),
})
export type AvailableNumber = Static<typeof AvailableNumber>

export const PurchasePhoneNumberRequest = Type.Object({
    phoneNumber: Type.String(),
    friendlyName: Type.Optional(Type.String()),
})
export type PurchasePhoneNumberRequest = Static<typeof PurchasePhoneNumberRequest>

export const AssignPhoneNumberRequest = Type.Object({
    chatbotId: Nullable(ApId),
})
export type AssignPhoneNumberRequest = Static<typeof AssignPhoneNumberRequest>
