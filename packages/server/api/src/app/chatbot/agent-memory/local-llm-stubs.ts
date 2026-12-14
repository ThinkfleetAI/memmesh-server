// Local stubs replacing the stripped chatbot/agent-llm-provider +
// chatbot/token-utils helpers. memory-graph-service and
// agent-user-profile-service used these to refine extracted
// entities/profiles via an LLM. With the chatbot runtime stripped,
// they fall back to heuristic-only behavior. Calls return safe
// defaults that match the upstream interface shape so the call sites
// stay structurally identical until the LLM layer moves into the
// Rust engine.

import { FastifyBaseLogger } from 'fastify'

type ResolveConfigArgs = {
    platformId: string
    aiProvider: string
    modelName: string
    temperature?: number
    maxTokens?: number
    maxSteps?: number
    reasoningMode?: boolean
}

export const agentLLMProvider = (_log: FastifyBaseLogger) => ({
    async resolveConfig(_args: ResolveConfigArgs): Promise<never> {
        throw new Error('agentLLMProvider.resolveConfig: LLM refinement is disabled in the memory product. The Rust engine will own LLM extraction.')
    },
    buildModel(_config: unknown): never {
        throw new Error('agentLLMProvider.buildModel: LLM refinement is disabled in the memory product. The Rust engine will own LLM extraction.')
    },
})

export function estimateTokens(text: string): number {
    // Rough heuristic: ~4 chars per token. Matches the upstream tokenizer
    // closely enough for budget-gate decisions until the Rust engine
    // exposes a real tokenizer.
    return Math.ceil(text.length / 4)
}
