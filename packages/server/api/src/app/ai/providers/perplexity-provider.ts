import { AIProviderModel, AIProviderModelType, PerplexityProviderAuthConfig, PerplexityProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const perplexityProvider: AIProviderStrategy<PerplexityProviderAuthConfig, PerplexityProviderConfig> = {
    name: 'Perplexity',
    async validateConnection(_authConfig: PerplexityProviderAuthConfig, _config: PerplexityProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        // Perplexity has no /models endpoint — we accept the key as-is.
        // A bad key will fail on the first real request.
    },
    async listModels(_authConfig: PerplexityProviderAuthConfig, _config: PerplexityProviderConfig): Promise<AIProviderModel[]> {
        // Perplexity does not expose a /models endpoint; return a static list.
        return PERPLEXITY_MODELS
    },
}

const PERPLEXITY_MODELS: AIProviderModel[] = [
    { id: 'llama-3.1-sonar-small-128k-online', name: 'Sonar Small 128K Online', type: AIProviderModelType.TEXT },
    { id: 'llama-3.1-sonar-large-128k-online', name: 'Sonar Large 128K Online', type: AIProviderModelType.TEXT },
    { id: 'llama-3.1-sonar-huge-128k-online', name: 'Sonar Huge 128K Online', type: AIProviderModelType.TEXT },
]
