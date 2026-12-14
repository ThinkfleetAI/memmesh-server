// Tiny axios-backed shim replacing the surface of the stripped
// @activepieces/pieces-common httpClient. AI providers use a small
// slice — sendRequest + GET/POST — so an inlined facade is cheaper
// than reviving the whole pieces-common workspace.

import axios, { AxiosRequestHeaders } from 'axios'

export enum HttpMethod {
    GET = 'GET',
    POST = 'POST',
    PUT = 'PUT',
    DELETE = 'DELETE',
    PATCH = 'PATCH',
}

export type AuthenticationType = 'BEARER_TOKEN' | 'API_KEY'

export type HttpRequest<Body = unknown> = {
    method: HttpMethod
    url: string
    headers?: Record<string, string>
    body?: Body
    queryParams?: Record<string, string>
    authentication?: {
        type: AuthenticationType
        token?: string
    }
}

export type HttpResponse<Body = unknown> = {
    status: number
    headers: Record<string, string>
    body: Body
}

export const httpClient = {
    async sendRequest<ResBody = unknown>(req: HttpRequest): Promise<HttpResponse<ResBody>> {
        const headers: Record<string, string> = { ...(req.headers ?? {}) }
        if (req.authentication?.type === 'BEARER_TOKEN' && req.authentication.token) {
            headers['Authorization'] = `Bearer ${req.authentication.token}`
        }
        const res = await axios.request<ResBody>({
            url: req.url,
            method: req.method,
            headers: headers as unknown as AxiosRequestHeaders,
            data: req.body,
            params: req.queryParams,
            validateStatus: () => true,
        })
        return {
            status: res.status,
            headers: res.headers as unknown as Record<string, string>,
            body: res.data,
        }
    },
}
