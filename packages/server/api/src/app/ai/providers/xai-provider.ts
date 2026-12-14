import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, XAIProviderAuthConfig, XAIProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const xaiProvider: AIProviderStrategy<XAIProviderAuthConfig, XAIProviderConfig> = {
    name: 'xAI',
    async validateConnection(authConfig: XAIProviderAuthConfig, config: XAIProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await xaiProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: XAIProviderAuthConfig, _config: XAIProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: { id: string }[] }>({
                url: 'https://api.x.ai/v1/models',
                method: HttpMethod.GET,
                headers: {
                    'Authorization': `Bearer ${authConfig.apiKey}`,
                    'Content-Type': 'application/json',
                },
            })

            return res.body.data.map((model) => ({
                id: model.id,
                name: model.id,
                type: AIProviderModelType.TEXT,
            }))
        }
        catch {
            return FALLBACK_XAI_MODELS
        }
    },
}

const FALLBACK_XAI_MODELS: AIProviderModel[] = [
    { id: 'grok-2', name: 'Grok 2', type: AIProviderModelType.TEXT },
    { id: 'grok-3', name: 'Grok 3', type: AIProviderModelType.TEXT },
    { id: 'grok-3-mini', name: 'Grok 3 Mini', type: AIProviderModelType.TEXT },
]
