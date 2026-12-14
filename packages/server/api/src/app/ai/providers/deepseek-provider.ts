import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, DeepSeekProviderAuthConfig, DeepSeekProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const deepseekProvider: AIProviderStrategy<DeepSeekProviderAuthConfig, DeepSeekProviderConfig> = {
    name: 'DeepSeek',
    async validateConnection(authConfig: DeepSeekProviderAuthConfig, config: DeepSeekProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await deepseekProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: DeepSeekProviderAuthConfig, _config: DeepSeekProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: { id: string }[] }>({
                url: 'https://api.deepseek.com/v1/models',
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
            return FALLBACK_DEEPSEEK_MODELS
        }
    },
}

const FALLBACK_DEEPSEEK_MODELS: AIProviderModel[] = [
    { id: 'deepseek-chat', name: 'DeepSeek Chat', type: AIProviderModelType.TEXT },
    { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', type: AIProviderModelType.TEXT },
]
