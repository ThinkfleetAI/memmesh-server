import { ActivepiecesError, AIProviderName, ErrorCode } from '@activepieces/shared'
import axios from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { aiProviderService } from '../ai/ai-provider-service'

const BATCH_SIZE = 100

export const embeddingService = (log: FastifyBaseLogger) => ({
    async generateEmbeddings(params: {
        platformId: string
        provider: AIProviderName
        model: string
        texts: string[]
    }): Promise<number[][]> {
        const { platformId, provider, model, texts } = params

        if (texts.length === 0) {
            return []
        }

        const { auth, config } = await aiProviderService(log).getConfigOrThrow({
            platformId,
            provider,
        })

        const allEmbeddings: number[][] = []

        for (let i = 0; i < texts.length; i += BATCH_SIZE) {
            const batch = texts.slice(i, i + BATCH_SIZE)
            const embeddings = await callEmbeddingApi({
                provider,
                auth,
                config,
                model,
                texts: batch,
                log,
            })
            allEmbeddings.push(...embeddings)
        }

        return allEmbeddings
    },
})

async function callEmbeddingApi(params: {
    provider: AIProviderName
    auth: { apiKey: string; [key: string]: unknown }
    config: Record<string, unknown>
    model: string
    texts: string[]
    log: FastifyBaseLogger
}): Promise<number[][]> {
    const { provider, auth, config, model, texts, log } = params

    const { url, headers } = getProviderEndpoint(provider, auth, config, model)

    try {
        const response = await axios.post(
            url,
            {
                model,
                input: texts,
            },
            {
                headers,
                timeout: 120000,
            },
        )

        const data = response.data?.data
        if (!Array.isArray(data)) {
            throw new Error('Unexpected embedding response format')
        }

        // Sort by index to ensure correct order
        const sorted = data.sort((a: { index: number }, b: { index: number }) => a.index - b.index)
        return sorted.map((item: { embedding: number[] }) => item.embedding)
    }
    catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error'
        log.error({ error, provider, model }, `Embedding API call failed: ${message}`)
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: {
                message: `Failed to generate embeddings with ${provider}/${model}: ${message}`,
            },
        })
    }
}

function getProviderEndpoint(
    provider: AIProviderName,
    auth: { apiKey: string; [key: string]: unknown },
    config: Record<string, unknown>,
    model: string,
): { url: string; headers: Record<string, string> } {
    switch (provider) {
        case AIProviderName.ACTIVEPIECES: {
            // ACTIVEPIECES provider routes through LiteLLM — use the baseUrl from config
            const baseUrl = ((config as { baseUrl?: string }).baseUrl ?? '').replace(/\/+$/, '')
            if (!baseUrl) {
                throw new Error('ACTIVEPIECES provider requires LITELLM_BASE_URL to be configured')
            }
            return {
                url: `${baseUrl}/v1/embeddings`,
                headers: {
                    'Authorization': `Bearer ${auth.apiKey}`,
                    'Content-Type': 'application/json',
                },
            }
        }
        case AIProviderName.OPENAI:
            return {
                url: 'https://api.openai.com/v1/embeddings',
                headers: {
                    'Authorization': `Bearer ${auth.apiKey}`,
                    'Content-Type': 'application/json',
                },
            }
        case AIProviderName.AZURE: {
            const resourceName = (config as { resourceName?: string }).resourceName
            if (!resourceName) {
                throw new Error('Azure resource name is required')
            }
            return {
                url: `https://${resourceName}.openai.azure.com/openai/deployments/${model}/embeddings?api-version=2024-02-01`,
                headers: {
                    'api-key': auth.apiKey,
                    'Content-Type': 'application/json',
                },
            }
        }
        case AIProviderName.CUSTOM: {
            const baseUrl = ((config as { baseUrl?: string }).baseUrl ?? '').replace(/\/+$/, '')
            const apiKeyHeader = (config as { apiKeyHeader?: string }).apiKeyHeader ?? 'Authorization'
            return {
                url: `${baseUrl}/v1/embeddings`,
                headers: {
                    [apiKeyHeader]: apiKeyHeader === 'Authorization' ? `Bearer ${auth.apiKey}` : auth.apiKey,
                    'Content-Type': 'application/json',
                },
            }
        }
        case AIProviderName.OPENROUTER:
            return {
                url: 'https://openrouter.ai/api/v1/embeddings',
                headers: {
                    'Authorization': `Bearer ${auth.apiKey}`,
                    'Content-Type': 'application/json',
                },
            }
        default:
            // Fall back to OpenAI-compatible endpoint
            return {
                url: 'https://api.openai.com/v1/embeddings',
                headers: {
                    'Authorization': `Bearer ${auth.apiKey}`,
                    'Content-Type': 'application/json',
                },
            }
    }
}
