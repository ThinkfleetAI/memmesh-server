import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, TogetherProviderAuthConfig, TogetherProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const togetherProvider: AIProviderStrategy<TogetherProviderAuthConfig, TogetherProviderConfig> = {
    name: 'Together AI',
    async validateConnection(authConfig: TogetherProviderAuthConfig, config: TogetherProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await togetherProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: TogetherProviderAuthConfig, _config: TogetherProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: { id: string }[] }>({
                url: 'https://api.together.xyz/v1/models',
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
            return FALLBACK_TOGETHER_MODELS
        }
    },
}

const FALLBACK_TOGETHER_MODELS: AIProviderModel[] = [
    { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', name: 'Llama 3.3 70B Instruct Turbo', type: AIProviderModelType.TEXT },
    { id: 'meta-llama/Llama-3.1-8B-Instruct-Turbo', name: 'Llama 3.1 8B Instruct Turbo', type: AIProviderModelType.TEXT },
]
