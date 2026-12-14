import { httpClient, HttpMethod } from './http-client'
import { AIProviderModel, AIProviderModelType, CopilotProviderAuthConfig, CopilotProviderConfig } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'

export const copilotProvider: AIProviderStrategy<CopilotProviderAuthConfig, CopilotProviderConfig> = {
    name: 'Microsoft Copilot',
    async validateConnection(authConfig: CopilotProviderAuthConfig, config: CopilotProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        await copilotProvider.listModels(authConfig, config)
    },
    async listModels(authConfig: CopilotProviderAuthConfig, config: CopilotProviderConfig): Promise<AIProviderModel[]> {
        const endpoint = `https://${config.resourceName}.openai.azure.com`
        const apiKey = authConfig.apiKey
        const apiVersion = '2024-10-21'

        if (!endpoint || !apiKey) {
            return []
        }

        try {
            const res = await httpClient.sendRequest<{ data: AzureDeployment[] }>({
                url: `${endpoint}/openai/deployments?api-version=${apiVersion}`,
                method: HttpMethod.GET,
                headers: {
                    'api-key': apiKey,
                    'Content-Type': 'application/json',
                },
            })

            const { data } = res.body

            return data.map((deployment: AzureDeployment) => ({
                id: deployment.name,
                name: deployment.name,
                type: AIProviderModelType.TEXT,
            }))
        }
        catch {
            return FALLBACK_COPILOT_MODELS
        }
    },
}

const FALLBACK_COPILOT_MODELS: AIProviderModel[] = [
    { id: 'gpt-4o', name: 'GPT-4o', type: AIProviderModelType.TEXT },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini', type: AIProviderModelType.TEXT },
    { id: 'o1', name: 'o1', type: AIProviderModelType.TEXT },
    { id: 'o1-mini', name: 'o1-mini', type: AIProviderModelType.TEXT },
]

type AzureDeployment = {
    name: string
}
