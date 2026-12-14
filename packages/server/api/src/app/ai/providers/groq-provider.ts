import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, GroqProviderAuthConfig, GroqProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const groqProvider: AIProviderStrategy<GroqProviderAuthConfig, GroqProviderConfig> = {
    name: 'Groq',
    async validateConnection(authConfig: GroqProviderAuthConfig, config: GroqProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await groqProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: GroqProviderAuthConfig, _config: GroqProviderConfig): Promise<AIProviderModel[]> {
        try {
            const res = await httpClient.sendRequest<{ data: { id: string }[] }>({
                url: 'https://api.groq.com/openai/v1/models',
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
            return FALLBACK_GROQ_MODELS
        }
    },
}

const FALLBACK_GROQ_MODELS: AIProviderModel[] = [
    { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', type: AIProviderModelType.TEXT },
    { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', type: AIProviderModelType.TEXT },
    { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B', type: AIProviderModelType.TEXT },
]
