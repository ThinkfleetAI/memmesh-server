import { AppSystemProp } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../system/system'

/**
 * Shared one-shot completion helper backed by the LiteLLM gateway.
 * Extracted from social-llm-service so any module needing a quick
 * "string in, string out" LLM call can reuse the same proxy +
 * timeout + error wrapping instead of duplicating fetch boilerplate.
 *
 * Configuration: reads `LITELLM_BASE_URL` + `LITELLM_MASTER_KEY` from
 * AppSystemProp. Throws when either is missing — callers should treat
 * that as a feature-gated "AI not configured" state, not a generic
 * 500.
 *
 * Model defaults to `gpt-4o-mini` because every caller so far does
 * short-form generation where Sonnet-level quality isn't needed and
 * the cost-per-call matters. Overridable per call.
 */
function getLitellmConfig(): { baseUrl: string, key: string } | null {
    const baseUrl = system.get(AppSystemProp.LITELLM_BASE_URL)
    const key = system.get(AppSystemProp.LITELLM_MASTER_KEY)
    if (!baseUrl || !key) return null
    return { baseUrl: `${baseUrl.replace(/\/$/, '')}/v1`, key }
}

export type LitellmCompletionParams = {
    log: FastifyBaseLogger
    systemPrompt: string
    userPrompt: string
    maxTokens: number
    temperature?: number
    /** Override the default model. */
    model?: string
    /** Override the default 15s timeout — bump for long generations. */
    timeoutMs?: number
}

export async function litellmComplete(params: LitellmCompletionParams): Promise<string> {
    const cfg = getLitellmConfig()
    if (!cfg) {
        throw new Error('LiteLLM not configured (LITELLM_BASE_URL / LITELLM_MASTER_KEY missing).')
    }
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${cfg.key}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model: params.model ?? 'gpt-4o-mini',
            messages: [
                { role: 'system', content: params.systemPrompt },
                { role: 'user', content: params.userPrompt },
            ],
            max_tokens: params.maxTokens,
            temperature: params.temperature ?? 0.7,
        }),
        signal: AbortSignal.timeout(params.timeoutMs ?? 15_000),
    })
    if (!res.ok) {
        const text = await res.text()
        params.log.warn({ status: res.status, body: text.slice(0, 200) }, '[litellm] completion failed')
        throw new Error(`LLM call failed: ${res.status}`)
    }
    const data = await res.json() as { choices: Array<{ message: { content: string | null } }> }
    return (data.choices[0]?.message?.content ?? '').trim()
}
