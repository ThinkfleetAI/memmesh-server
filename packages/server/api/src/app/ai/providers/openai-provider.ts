import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, OpenAIProviderAuthConfig, OpenAIProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const openaiProvider: AIProviderStrategy<OpenAIProviderAuthConfig, OpenAIProviderConfig> = {
    name: 'OpenAI',
    async validateConnection(authConfig: OpenAIProviderAuthConfig, config: OpenAIProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await openaiProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: OpenAIProviderAuthConfig, _config: OpenAIProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: OpenAIModel[] }>({
                url: 'https://api.openai.com/v1/models',
                method: HttpMethod.GET,
                headers: {
                    'Authorization': `Bearer ${authConfig.apiKey}`,
                    'Content-Type': 'application/json',
                },
            })

            const { data } = res.body

            return data.map((model: OpenAIModel) => ({
                id: model.id,
                name: model.id,
                type: openaiImageModels.includes(model.id)
                    ? AIProviderModelType.IMAGE
                    : openaiEmbeddingPrefixes.some(prefix => model.id.startsWith(prefix))
                        ? AIProviderModelType.EMBEDDING
                        : AIProviderModelType.TEXT,
            }))
        }
        catch {
            return FALLBACK_OPENAI_MODELS
        }
    },
}

const openaiImageModels = [
    'gpt-image-1',
    'dall-e-3',
    'dall-e-2',
]

const openaiEmbeddingPrefixes = [
    'text-embedding-',
]

const FALLBACK_OPENAI_MODELS: AIProviderModel[] = [
    { id: 'gpt-4o', name: 'GPT-4o', type: AIProviderModelType.TEXT },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini', type: AIProviderModelType.TEXT },
    { id: 'gpt-4.1', name: 'GPT-4.1', type: AIProviderModelType.TEXT },
    { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini', type: AIProviderModelType.TEXT },
    { id: 'gpt-4.1-nano', name: 'GPT-4.1 Nano', type: AIProviderModelType.TEXT },
    { id: 'o3-mini', name: 'o3-mini', type: AIProviderModelType.TEXT },
    { id: 'text-embedding-3-small', name: 'Text Embedding 3 Small', type: AIProviderModelType.EMBEDDING },
    { id: 'text-embedding-3-large', name: 'Text Embedding 3 Large', type: AIProviderModelType.EMBEDDING },
    { id: 'text-embedding-ada-002', name: 'Text Embedding Ada 002', type: AIProviderModelType.EMBEDDING },
    { id: 'dall-e-3', name: 'DALL-E 3', type: AIProviderModelType.IMAGE },
]

type OpenAIModel = {
    id: string
}