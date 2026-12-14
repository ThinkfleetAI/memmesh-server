import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { PersonaCategory, PersonaToolProfile } from './persona-types'

export { PersonaCategory, PersonaToolProfile } from './persona-types'

export const Persona = Type.Object({
    ...BaseModelSchema,
    platformId: Nullable(Type.String()),
    projectId: Nullable(Type.String()),
    name: Type.String(),
    description: Type.String(),
    icon: Type.String(),
    category: Type.Enum(PersonaCategory),
    systemPromptTemplate: Type.String(),
    toolProfile: Type.Enum(PersonaToolProfile),
    defaultAiProvider: Type.String(),
    defaultModelId: Type.String(),
    defaultTemperature: Type.Number(),
    defaultMaxTokens: Type.Number(),
    defaultReasoningMode: Type.Boolean(),
    expertisePack: Nullable(Type.String()),
    isSystem: Type.Boolean(),
})
export type Persona = Static<typeof Persona>

export const CreatePersonaRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    description: Type.String({ minLength: 1, maxLength: 2048 }),
    icon: Type.String({ minLength: 1, maxLength: 64 }),
    category: Type.Enum(PersonaCategory),
    systemPromptTemplate: Type.String({ minLength: 1 }),
    toolProfile: Type.Optional(Type.Enum(PersonaToolProfile)),
    defaultAiProvider: Type.Optional(Type.String()),
    defaultModelId: Type.Optional(Type.String()),
    defaultTemperature: Type.Optional(Type.Number({ minimum: 0, maximum: 2 })),
    defaultMaxTokens: Type.Optional(Type.Number({ minimum: 1, maximum: 200000 })),
    defaultReasoningMode: Type.Optional(Type.Boolean()),
    expertisePack: Type.Optional(Type.String()),
})
export type CreatePersonaRequest = Static<typeof CreatePersonaRequest>

export const UpdatePersonaRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    description: Type.String({ minLength: 1, maxLength: 2048 }),
    icon: Type.String({ minLength: 1, maxLength: 64 }),
    category: Type.Enum(PersonaCategory),
    systemPromptTemplate: Type.String({ minLength: 1 }),
    toolProfile: Type.Enum(PersonaToolProfile),
    defaultAiProvider: Type.String(),
    defaultModelId: Type.String(),
    defaultTemperature: Type.Number({ minimum: 0, maximum: 2 }),
    defaultMaxTokens: Type.Number({ minimum: 1, maximum: 200000 }),
    defaultReasoningMode: Type.Boolean(),
    expertisePack: Nullable(Type.String()),
}))
export type UpdatePersonaRequest = Static<typeof UpdatePersonaRequest>

export const ListPersonasRequest = Type.Object({
    projectId: Type.Optional(ApId),
    category: Type.Optional(Type.Enum(PersonaCategory)),
})
export type ListPersonasRequest = Static<typeof ListPersonasRequest>

export * from './system-personas'
