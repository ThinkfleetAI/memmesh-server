import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, MoonshotProviderAuthConfig, MoonshotProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const moonshotProvider: AIProviderStrategy<MoonshotProviderAuthConfig, MoonshotProviderConfig> = {
    name: 'Moonshot AI',
    async validateConnection(authConfig: MoonshotProviderAuthConfig, config: MoonshotProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await moonshotProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: MoonshotProviderAuthConfig, _config: MoonshotProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: { id: string }[] }>({
                url: 'https://api.moonshot.cn/v1/models',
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
            return FALLBACK_MOONSHOT_MODELS
        }
    },
}

const FALLBACK_MOONSHOT_MODELS: AIProviderModel[] = [
    { id: 'moonshot-v1-8k', name: 'Moonshot V1 8K', type: AIProviderModelType.TEXT },
    { id: 'moonshot-v1-32k', name: 'Moonshot V1 32K', type: AIProviderModelType.TEXT },
    { id: 'moonshot-v1-128k', name: 'Moonshot V1 128K', type: AIProviderModelType.TEXT },
]
