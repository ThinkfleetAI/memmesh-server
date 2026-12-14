import { Type, Static } from '@sinclair/typebox'
import { Nullable } from '../common/base-model'
import { AiCreditsAutoTopUpState } from '../platform/platform.model'

export enum ApSubscriptionStatus {
    ACTIVE = 'active',
    CANCELED = 'canceled',
}

export const PRICE_PER_EXTRA_ACTIVE_FLOWS = 5

export function isCloudPlanButNotEnterprise(plan?: string): boolean {
    return plan === 'standard'
}

export const UpdateActiveFlowsAddonParamsSchema = Type.Object({
    newActiveFlowsLimit: Type.Number(),
})
export type UpdateActiveFlowsAddonParams = Static<typeof UpdateActiveFlowsAddonParamsSchema>

export const CreateCheckoutSessionParamsSchema = Type.Object({
    newActiveFlowsLimit: Type.Number(),
})
export type CreateSubscriptionParams = Static<typeof CreateCheckoutSessionParamsSchema>

export const CreateAICreditCheckoutSessionParamsSchema = Type.Object({
    aiCredits: Type.Number(),
})
export type CreateAICreditCheckoutSessionParams = Static<typeof CreateAICreditCheckoutSessionParamsSchema>

export const CreateWebSearchCreditCheckoutSessionParamsSchema = Type.Object({
    webSearches: Type.Number(),
})
export type CreateWebSearchCreditCheckoutSessionParams = Static<typeof CreateWebSearchCreditCheckoutSessionParamsSchema>

export const CreateSmsCreditCheckoutSessionParamsSchema = Type.Object({
    smsCredits: Type.Number(),
})
export type CreateSmsCreditCheckoutSessionParams = Static<typeof CreateSmsCreditCheckoutSessionParamsSchema>

export const CreateVoiceMinuteCheckoutSessionParamsSchema = Type.Object({
    voiceMinutes: Type.Number(),
})
export type CreateVoiceMinuteCheckoutSessionParams = Static<typeof CreateVoiceMinuteCheckoutSessionParamsSchema>

export const CreatePlanCheckoutSessionParamsSchema = Type.Object({
    planDefinitionId: Type.String(),
    billingCycle: Type.Union([Type.Literal('monthly'), Type.Literal('yearly')]),
})
export type CreatePlanCheckoutSessionParams = Static<typeof CreatePlanCheckoutSessionParamsSchema>

export const UpdateAICreditsAutoTopUpParamsSchema = Type.Union([
    Type.Object({
        state: Type.Literal(AiCreditsAutoTopUpState.ENABLED),
        minThreshold: Type.Number(),
        creditsToAdd: Type.Number(),
        maxMonthlyLimit: Nullable(Type.Number()),
    }),
    Type.Object({
        state: Type.Literal(AiCreditsAutoTopUpState.DISABLED),
    }),
])
export type UpdateAICreditsAutoTopUpParams = Static<typeof UpdateAICreditsAutoTopUpParamsSchema>
