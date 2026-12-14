import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export const ChatbotSkill = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    content: Type.String(),
    enabled: Type.Boolean(),
    priority: Type.Number(),
})
export type ChatbotSkill = Static<typeof ChatbotSkill>

export type SkillExecutionStats = {
    timesUsed: number
    successCount: number
    failCount: number
    lastUsedAt?: string
}

export type SkillPitfall = {
    description: string
    resolution: string
    addedAt: string
}

export const CreateChatbotSkillRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 2048 }))),
    content: Type.String({ minLength: 1, maxLength: 50000 }),
    enabled: Type.Optional(Type.Boolean()),
    priority: Type.Optional(Type.Number({ minimum: 0 })),
})
export type CreateChatbotSkillRequest = Static<typeof CreateChatbotSkillRequest>

export const UpdateChatbotSkillRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Nullable(Type.String({ maxLength: 2048 })),
    content: Type.String({ minLength: 1, maxLength: 50000 }),
    enabled: Type.Boolean(),
    priority: Type.Number({ minimum: 0 }),
}))
export type UpdateChatbotSkillRequest = Static<typeof UpdateChatbotSkillRequest>

export const OptimizeSkillContentRequest = Type.Object({
    content: Type.String({ minLength: 1, maxLength: 100000 }),
})
export type OptimizeSkillContentRequest = Static<typeof OptimizeSkillContentRequest>

export const OptimizeSkillContentResponse = Type.Object({
    optimizedContent: Type.String(),
    originalTokenEstimate: Type.Number(),
    optimizedTokenEstimate: Type.Number(),
    reductionPercent: Type.Number(),
})
export type OptimizeSkillContentResponse = Static<typeof OptimizeSkillContentResponse>
