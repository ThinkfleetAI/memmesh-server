import axios, { AxiosError, AxiosInstance } from 'axios'
import axiosRetry from 'axios-retry'
import { LagoApiError, LagoConfigError, LagoNotFoundError } from './errors'

export type LagoHttpConfig = {
    baseUrl: string
    apiKey: string
    timeoutMs?: number
}

/**
 * Encode a value for use as a path segment in a Lago URL.
 *
 * Lago is a Rails app, and Rails strips the trailing `.com` part of an
 * `:id` param as if it were a format extension (`format=com`), so
 * `GET /customers/foo@bar.com` returns 404 even though the customer exists.
 *
 * Use this helper when interpolating customer / subscription / wallet
 * external_ids into URL paths — it encodes the dot to `%2E` so Rails
 * routing sees the full string as the id.
 */
export function encodePathSegment(value: string): string {
    return encodeURIComponent(value).replace(/\./g, '%2E')
}

export class LagoHttp {
    private readonly axios: AxiosInstance

    constructor(config: LagoHttpConfig) {
        if (!config.baseUrl) throw new LagoConfigError('baseUrl is required')
        if (!config.apiKey) throw new LagoConfigError('apiKey is required')

        this.axios = axios.create({
            baseURL: config.baseUrl.replace(/\/$/, '') + '/api/v1',
            timeout: config.timeoutMs ?? 10_000,
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
                'Content-Type': 'application/json',
            },
        })

        axiosRetry(this.axios, {
            retries: 2,
            retryCondition: (err) => {
                const status = err.response?.status
                if (status === undefined) return true
                return status >= 500 && status < 600
            },
            retryDelay: axiosRetry.exponentialDelay,
        })
    }

    async get<T>(path: string): Promise<T> {
        return this.request<T>('GET', path)
    }

    async post<T>(path: string, body: unknown): Promise<T> {
        return this.request<T>('POST', path, body)
    }

    async put<T>(path: string, body: unknown): Promise<T> {
        return this.request<T>('PUT', path, body)
    }

    async patch<T>(path: string, body: unknown): Promise<T> {
        return this.request<T>('PATCH', path, body)
    }

    async delete<T>(path: string): Promise<T> {
        return this.request<T>('DELETE', path)
    }

    /** GET that resolves to null on 404 instead of throwing. */
    async getOrNull<T>(path: string): Promise<T | null> {
        try {
            return await this.get<T>(path)
        }
        catch (err) {
            if (err instanceof LagoNotFoundError) return null
            throw err
        }
    }

    private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
        try {
            const res = await this.axios.request<T>({ method, url: path, data: body })
            return res.data
        }
        catch (err) {
            throw this.normalizeError(err, path)
        }
    }

    private normalizeError(err: unknown, path: string): Error {
        if (!(err instanceof AxiosError)) {
            return err instanceof Error ? err : new Error(String(err))
        }
        const status = err.response?.status ?? 0
        const data = err.response?.data as
            | { error?: string, code?: string, error_details?: unknown }
            | undefined
        const message = data?.error ?? err.message
        const code = data?.code ?? 'lago_error'

        if (status === 404) {
            return new LagoNotFoundError('resource', path)
        }
        return new LagoApiError(status, code, message, data?.error_details)
    }
}
