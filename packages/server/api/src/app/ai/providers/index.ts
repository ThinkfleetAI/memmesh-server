import { AppSystemProp } from '@activepieces/server-shared'
import { AIProviderAuthConfig, AIProviderConfig, AIProviderModel, AIProviderModelType, AIProviderName } from '@activepieces/shared'
import { system } from '../../helper/system/system'
import { AIProviderStrategy } from './ai-provider'
import { anthropicProvider } from './anthropic-provider'
import { azureProvider } from './azure-provider'
import { cloudflareGatewayProvider } from './cloudflare-gateway-provider'
import { copilotProvider } from './copilot-provider'
import { deepseekProvider } from './deepseek-provider'
import { googleProvider } from './google-provider'
import { groqProvider } from './groq-provider'
import { moonshotProvider } from './moonshot-provider'
import { openAICompatibleProvider } from './openai-compatible-gateway-provider'
import { openaiProvider } from './openai-provider'
import { openRouterProvider } from './openrouter-provider'
import { perplexityProvider } from './perplexity-provider'
import { togetherProvider } from './together-provider'
import { xaiProvider } from './xai-provider'

export const aiProviders: Record<AIProviderName, AIProviderStrategy<AIProviderAuthConfig, AIProviderConfig>> = {
    [AIProviderName.OPENAI]: openaiProvider,
    [AIProviderName.ANTHROPIC]: anthropicProvider,
    [AIProviderName.OPENROUTER]: openRouterProvider,
    [AIProviderName.AZURE]: azureProvider,
    [AIProviderName.GOOGLE]: googleProvider,
    [AIProviderName.COPILOT]: copilotProvider,
    [AIProviderName.GROQ]: groqProvider,
    [AIProviderName.DEEPSEEK]: deepseekProvider,
    [AIProviderName.XAI]: xaiProvider,
    [AIProviderName.TOGETHER]: togetherProvider,
    [AIProviderName.PERPLEXITY]: perplexityProvider,
    [AIProviderName.MOONSHOT]: moonshotProvider,
    [AIProviderName.CLOUDFLARE_GATEWAY]: cloudflareGatewayProvider,
    [AIProviderName.CUSTOM]: openAICompatibleProvider,
    [AIProviderName.ACTIVEPIECES]: {
        name: 'ThinkFleet',
        async validateConnection(_authConfig, _config, _log): Promise<void> {
            // ThinkFleet provider is managed internally via LiteLLM, no external validation needed
        },
        async listModels(_authConfig, _config): Promise<AIProviderModel[]> {
            const baseUrl = system.get(AppSystemProp.LITELLM_BASE_URL)
            if (!baseUrl) {
                return []
            }
            const masterKey = system.get(AppSystemProp.LITELLM_MASTER_KEY)
            const res = await fetch(`${baseUrl.replace(/\/$/, '')}/model/info`, {
                method: 'GET',
                headers: {
                    ...(masterKey ? { Authorization: `Bearer ${masterKey}` } : {}),
                    'Content-Type': 'application/json',
                },
            })
            if (!res.ok) {
                return []
            }
            const data = await res.json() as { data?: Array<{ model_name: string; model_info?: { mode?: string } }> }
            return (data.data ?? []).map((m) => ({
                id: m.model_name,
                name: m.model_name,
                type: mapLitellmMode(m.model_info?.mode),
            }))
        },
    },
}

function mapLitellmMode(mode: string | undefined): AIProviderModelType {
    switch (mode) {
        case 'embedding':
            return AIProviderModelType.EMBEDDING
        case 'image_generation':
            return AIProviderModelType.IMAGE
        default:
            return AIProviderModelType.TEXT
    }
}

export { AIProviderStrategy } from './ai-provider'
