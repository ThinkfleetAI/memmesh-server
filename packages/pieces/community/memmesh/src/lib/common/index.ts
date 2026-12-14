import {
  httpClient,
  HttpMethod,
  HttpRequest,
  AuthenticationType,
} from '@activepieces/pieces-common'

/**
 * Self-connection to the memory API.
 *
 * A MemMesh flow runs INSIDE the platform, so it authenticates to itself using
 * the AP engine's execution context — no user connection is needed. `apiUrl` and
 * `token` come from `context.server` (the engine mints a project-scoped ENGINE
 * token and hands the piece the internal API base URL); `projectId` comes from
 * `context.project.id`. The memory API accepts the ENGINE principal on the
 * project-scoped memory routes — the project + platform are baked into the token,
 * so a flow can only touch its own project's memory.
 */
export type MemmeshServer = {
  apiUrl: string
  token: string
  projectId: string
}

const normalizeBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, '')

/**
 * Issue an authenticated request against a project-scoped memory route.
 * `path` is the part AFTER `/v1/projects/:projectId`, e.g. `/memory/bulk`.
 */
export async function memmeshApiCall<T>({
  server,
  method,
  path,
  body,
  queryParams,
}: {
  server: MemmeshServer
  method: HttpMethod
  path: string
  body?: unknown
  queryParams?: Record<string, string>
}): Promise<T> {
  const request: HttpRequest = {
    method,
    url: `${normalizeBaseUrl(server.apiUrl)}/v1/projects/${server.projectId}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: server.token,
    },
    ...(body !== undefined ? { body } : {}),
    ...(queryParams !== undefined ? { queryParams } : {}),
  }
  const response = await httpClient.sendRequest<T>(request)
  return response.body
}
