import { Type, Static } from '@sinclair/typebox'

export const DialecticEntry = Type.Object({
    thesis: Type.String(),
    antithesis: Type.String(),
    synthesis: Type.String(),
    timestamp: Type.String(),
    source: Type.Optional(Type.String()),
})

export const UserProfile = Type.Object({
    communicationStyle: Type.Optional(Type.String()),
    expertiseAreas: Type.Optional(Type.Array(Type.String())),
    preferences: Type.Optional(Type.Array(Type.String())),
    goals: Type.Optional(Type.Array(Type.String())),
    personalityTraits: Type.Optional(Type.Array(Type.String())),
    contextNeeds: Type.Optional(Type.String()),
    dialecticHistory: Type.Optional(Type.Array(DialecticEntry)),
})

export type DialecticEntry = Static<typeof DialecticEntry>
export type UserProfile = Static<typeof UserProfile>
