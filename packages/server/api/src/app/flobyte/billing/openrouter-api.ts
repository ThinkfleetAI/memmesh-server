import { AppSystemProp } from '@activepieces/server-shared'
import { system } from '../../helper/system/system'

function getLiteLLMConfig() {
    const baseUrl = system.getOrThrow(AppSystemProp.LITELLM_BASE_URL)
    const masterKey = system.getOrThrow(AppSystemProp.LITELLM_MASTER_KEY)
    return { baseUrl: baseUrl.replace(/\/$/, ''), masterKey }
}

export const openRouterApi = {
    async createKey(request: CreateKeyRequest): Promise<CreateKeyResponse> {
        const { baseUrl, masterKey } = getLiteLLMConfig()

        const res = await fetch(`${baseUrl}/key/generate`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${masterKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                max_budget: request.limit ?? null,
                budget_duration: request.limit_reset === 'monthly' ? '1mo' : undefined,
                metadata: { name: request.name },
                key_alias: request.name,
            }),
        })

        if (!res.ok) {
            const text = await res.text()
            throw new Error(`[LiteLLM] createKey error: ${res.status} ${text}`)
        }

        const data = await res.json() as LiteLLMKeyGenerateResponse

        return {
            key: data.key,
            data: litellmKeyToOpenRouterKey(data.key, {
                max_budget: request.limit ?? null,
                spend: 0,
                key_alias: request.name,
                key_name: request.name,
                created_at: new Date().toISOString(),
                updated_at: null,
                expires: null,
            }),
        }
    },

    async updateKey(request: UpdateKeyRequest): Promise<UpdateKeyResponse> {
        const { baseUrl, masterKey } = getLiteLLMConfig()
        const { hash, ...rest } = request

        const res = await fetch(`${baseUrl}/key/update`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${masterKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                key: hash,
                max_budget: rest.limit ?? undefined,
            }),
        })

        if (!res.ok) {
            const text = await res.text()
            throw new Error(`[LiteLLM] updateKey error: ${res.status} ${text}`)
        }

        // Fetch updated key info to return consistent data
        const info = await this.getKey({ hash })
        return { data: info.data }
    },

    async getKey(request: GetKeyRequest): Promise<GetKeyResponse> {
        const { baseUrl, masterKey } = getLiteLLMConfig()

        const res = await fetch(`${baseUrl}/key/info?key=${encodeURIComponent(request.hash)}`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${masterKey}`,
                'Content-Type': 'application/json',
            },
        })

        if (!res.ok) {
            const text = await res.text()
            throw new Error(`[LiteLLM] getKey error: ${res.status} ${text}`)
        }

        const data = await res.json() as LiteLLMKeyInfoResponse
        return {
            data: litellmKeyToOpenRouterKey(request.hash, data.info ?? data),
        }
    },

    async listKeys(_request: ListKeysRequest): Promise<ListKeysResponse> {
        const { baseUrl, masterKey } = getLiteLLMConfig()

        const res = await fetch(`${baseUrl}/key/list`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${masterKey}`,
                'Content-Type': 'application/json',
            },
        })

        if (!res.ok) {
            const text = await res.text()
            throw new Error(`[LiteLLM] listKeys error: ${res.status} ${text}`)
        }

        const data = await res.json() as LiteLLMKeyListResponse
        const keys = (data.keys ?? []).map((k: LiteLLMKeyInfo) =>
            litellmKeyToOpenRouterKey(k.token ?? '', k),
        )
        return { data: keys }
    },
}

/**
 * Map LiteLLM key info to the OpenRouterApikey shape used by consumers.
 * LiteLLM tracks cumulative `spend` and `max_budget`.
 * OpenRouter uses `usage`, `limit`, and `limit_remaining`.
 */
function litellmKeyToOpenRouterKey(keyOrHash: string, info: LiteLLMKeyInfo): OpenRouterApikey {
    const spend = info.spend ?? 0
    const maxBudget = info.max_budget ?? null

    return {
        hash: keyOrHash,
        name: info.key_alias ?? info.key_name ?? '',
        label: info.key_alias ?? info.key_name ?? '',
        disabled: false,

        limit: maxBudget,
        limit_remaining: maxBudget !== null ? Math.max(0, maxBudget - spend) : null,
        limit_reset: null,

        include_byok_in_limit: false,

        usage: spend,
        usage_daily: 0,
        usage_weekly: 0,
        usage_monthly: spend,

        byok_usage: 0,
        byok_usage_daily: 0,
        byok_usage_weekly: 0,
        byok_usage_monthly: 0,

        created_at: info.created_at ?? new Date().toISOString(),
        updated_at: info.updated_at ?? null,
        expires_at: info.expires ?? null,
    }
}

// ─── LiteLLM Response Types ─────────────────────────────────────────────────

type LiteLLMKeyGenerateResponse = {
    key: string
    key_name?: string
    expires?: string | null
    max_budget?: number | null
    user_id?: string
    team_id?: string
}

type LiteLLMKeyInfo = {
    token?: string
    key_name?: string
    key_alias?: string
    spend?: number
    max_budget?: number | null
    created_at?: string
    updated_at?: string | null
    expires?: string | null
}

type LiteLLMKeyInfoResponse = {
    key?: string
    info?: LiteLLMKeyInfo
    spend?: number
    max_budget?: number | null
    key_name?: string
    key_alias?: string
    created_at?: string
    updated_at?: string | null
    expires?: string | null
}

type LiteLLMKeyListResponse = {
    keys?: LiteLLMKeyInfo[]
}

// ─── Existing Types (kept for consumers) ────────────────────────────────────

type CreateKeyRequest = {
    name: string
    limit?: number
    limit_reset?: LimitReset
    include_byok_in_limit?: boolean
    expires_at?: Date
}
type CreateKeyResponse = {
    key: string
    data: OpenRouterApikey
}

type UpdateKeyRequest = {
    hash: string
    name?: string
    limit?: number
    limit_reset?: LimitReset | null
    include_byok_in_limit?: boolean
    expires_at?: Date
}
type UpdateKeyResponse = {
    data: OpenRouterApikey
}

type GetKeyRequest = {
    hash: string
}
type GetKeyResponse = {
    data: OpenRouterApikey
}

type ListKeysRequest = {
    offset?: number
    include_disabled?: 'true' | 'false'
}
type ListKeysResponse = {
    data: OpenRouterApikey[]
}

type LimitReset = 'daily' | 'weekly' | 'monthly'

export type OpenRouterApikey = {
    hash: string
    name: string
    label: string
    disabled: boolean

    limit: number | null
    limit_remaining: number | null
    limit_reset: LimitReset | null

    include_byok_in_limit: boolean

    usage: number
    usage_daily: number
    usage_weekly: number
    usage_monthly: number

    byok_usage: number
    byok_usage_daily: number
    byok_usage_weekly: number
    byok_usage_monthly: number

    created_at: string
    updated_at: string | null
    expires_at: string | null
}
