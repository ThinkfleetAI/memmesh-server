import { Static, Type } from '@sinclair/typebox'
import { VoiceProvider } from '../chatbot/chatbot'
import { BaseModelSchema, Nullable } from '../common/base-model'

export interface VoiceCatalogEntry {
    id: string
    name: string
    gender: 'female' | 'male'
    language: string
    accent: string
    provider: VoiceProvider
}

export enum VoiceGender {
    FEMALE = 'female',
    MALE = 'male',
}

export const VoiceCatalogRecord = Type.Object({
    ...BaseModelSchema,
    voiceId: Type.String(),
    name: Type.String(),
    gender: Type.Enum(VoiceGender),
    language: Type.String(),
    accent: Type.String(),
    provider: Type.Enum(VoiceProvider),
    isActive: Type.Boolean(),
    isSystem: Type.Boolean(),
    platformId: Nullable(Type.String()),
    sortOrder: Type.Integer(),
})
export type VoiceCatalogRecord = Static<typeof VoiceCatalogRecord>

export const UpdateVoiceCatalogRecordRequest = Type.Object({
    name: Type.Optional(Type.String()),
    gender: Type.Optional(Type.Enum(VoiceGender)),
    language: Type.Optional(Type.String()),
    accent: Type.Optional(Type.String()),
    isActive: Type.Optional(Type.Boolean()),
    sortOrder: Type.Optional(Type.Integer()),
})
export type UpdateVoiceCatalogRecordRequest = Static<typeof UpdateVoiceCatalogRecordRequest>

export const CreateVoiceCatalogRecordRequest = Type.Object({
    voiceId: Type.String(),
    name: Type.String(),
    gender: Type.Enum(VoiceGender),
    language: Type.String(),
    accent: Type.String(),
    provider: Type.Enum(VoiceProvider),
    sortOrder: Type.Optional(Type.Integer()),
})
export type CreateVoiceCatalogRecordRequest = Static<typeof CreateVoiceCatalogRecordRequest>

export const DEEPGRAM_VOICES: VoiceCatalogEntry[] = [
    // Gen 1 — English
    { id: 'aura-asteria-en', name: 'Asteria', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-luna-en', name: 'Luna', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-stella-en', name: 'Stella', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-athena-en', name: 'Athena', gender: 'female', language: 'en', accent: 'British', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-hera-en', name: 'Hera', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-orion-en', name: 'Orion', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-arcas-en', name: 'Arcas', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-perseus-en', name: 'Perseus', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-angus-en', name: 'Angus', gender: 'male', language: 'en', accent: 'Irish', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-orpheus-en', name: 'Orpheus', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-helios-en', name: 'Helios', gender: 'male', language: 'en', accent: 'British', provider: VoiceProvider.DEEPGRAM },
    { id: 'aura-zeus-en', name: 'Zeus', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.DEEPGRAM },
]

export const ELEVENLABS_VOICES: VoiceCatalogEntry[] = [
    { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'jBpfuIE2acCO8z3wKNLl', name: 'Gigi', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'jsCqWAovK2LkecY7zXl4', name: 'Freya', gender: 'female', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: '29vD33N1CtxCmqQRPOHJ', name: 'Drew', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: '2EiwWnXFnvU5JabPnv8n', name: 'Clyde', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'VR6AewLTigWG4xSOukaG', name: 'Arnold', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
    { id: 'yoZ06aMxZJJ28mfd3POQ', name: 'Sam', gender: 'male', language: 'en', accent: 'American', provider: VoiceProvider.ELEVENLABS },
]

export const OPENAI_VOICES: VoiceCatalogEntry[] = [
    { id: 'alloy', name: 'Alloy', gender: 'female', language: 'en', accent: 'Neutral', provider: VoiceProvider.OPENAI },
    { id: 'echo', name: 'Echo', gender: 'male', language: 'en', accent: 'Neutral', provider: VoiceProvider.OPENAI },
    { id: 'fable', name: 'Fable', gender: 'male', language: 'en', accent: 'British', provider: VoiceProvider.OPENAI },
    { id: 'onyx', name: 'Onyx', gender: 'male', language: 'en', accent: 'Neutral', provider: VoiceProvider.OPENAI },
    { id: 'nova', name: 'Nova', gender: 'female', language: 'en', accent: 'Neutral', provider: VoiceProvider.OPENAI },
    { id: 'shimmer', name: 'Shimmer', gender: 'female', language: 'en', accent: 'Neutral', provider: VoiceProvider.OPENAI },
]

export const ALL_VOICES: VoiceCatalogEntry[] = [
    ...DEEPGRAM_VOICES,
    ...ELEVENLABS_VOICES,
    ...OPENAI_VOICES,
]

export function getVoicesByProvider(provider: VoiceProvider): VoiceCatalogEntry[] {
    switch (provider) {
        case VoiceProvider.DEEPGRAM: return DEEPGRAM_VOICES
        case VoiceProvider.ELEVENLABS: return ELEVENLABS_VOICES
        case VoiceProvider.OPENAI: return OPENAI_VOICES
        default: return DEEPGRAM_VOICES
    }
}

export function getDefaultVoiceId(provider: VoiceProvider): string {
    switch (provider) {
        case VoiceProvider.DEEPGRAM: return 'aura-asteria-en'
        case VoiceProvider.ELEVENLABS: return '21m00Tcm4TlvDq8ikWAM'
        case VoiceProvider.OPENAI: return 'alloy'
        default: return 'aura-asteria-en'
    }
}
