import { Type, Static } from '@sinclair/typebox'

// Per-million-token pricing in USD
type ModelPricing = {
    inputPerMillion: number
    outputPerMillion: number
}

const MODEL_PRICING: Record<string, ModelPricing> = {
    // Anthropic
    'anthropic:claude-haiku': { inputPerMillion: 0.80, outputPerMillion: 4.00 },
    'anthropic:claude-sonnet': { inputPerMillion: 3.00, outputPerMillion: 15.00 },
    'anthropic:claude-opus': { inputPerMillion: 15.00, outputPerMillion: 75.00 },
    // OpenAI
    'openai:gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.60 },
    'openai:gpt-4o': { inputPerMillion: 2.50, outputPerMillion: 10.00 },
    'openai:o1': { inputPerMillion: 15.00, outputPerMillion: 60.00 },
    'openai:o3': { inputPerMillion: 10.00, outputPerMillion: 40.00 },
    // Google
    'google:gemini-flash': { inputPerMillion: 0.10, outputPerMillion: 0.40 },
    'google:gemini-pro': { inputPerMillion: 1.25, outputPerMillion: 5.00 },
}

// Fallback: Sonnet-tier pricing for unknown models
const FALLBACK_PRICING: ModelPricing = { inputPerMillion: 3.00, outputPerMillion: 15.00 }

function findPricing(provider: string, model: string): ModelPricing {
    const normalizedProvider = provider.toLowerCase()
    const normalizedModel = model.toLowerCase()

    // Try exact provider:model-prefix match
    for (const [key, pricing] of Object.entries(MODEL_PRICING)) {
        const [prov, modelPrefix] = key.split(':')
        if (normalizedProvider.includes(prov) && normalizedModel.includes(modelPrefix)) {
            return pricing
        }
    }

    return FALLBACK_PRICING
}

export function calculateCost(params: {
    provider: string
    model: string
    inputTokens: number
    outputTokens: number
}): number {
    const pricing = findPricing(params.provider, params.model)
    const inputCost = (params.inputTokens / 1_000_000) * pricing.inputPerMillion
    const outputCost = (params.outputTokens / 1_000_000) * pricing.outputPerMillion
    return Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000 // 6 decimal places
}

export const TokenUsage = Type.Object({
    inputTokens: Type.Number(),
    outputTokens: Type.Number(),
    totalTokens: Type.Number(),
    estimatedCostUsd: Type.Number(),
})

export type TokenUsage = Static<typeof TokenUsage>

export function formatCost(usd: number): string {
    if (usd < 0.01) {
        return `$${usd.toFixed(4)}`
    }
    return `$${usd.toFixed(2)}`
}
