import { createAction, Property } from '@activepieces/pieces-framework'
import { HttpMethod } from '@activepieces/pieces-common'
import { memmeshApiCall } from '../common'

type ObserveResponse = {
  // The memories the engine decided to keep. Shape mirrors the engine's
  // MemoryItem; left loose here so downstream steps can iterate freely.
  saved: unknown[]
  // How many extraction candidates were found before the dedupe/budget pass.
  candidateCount: number
}

/**
 * Feed raw content to a project's brain and let the engine do the work. Unlike
 * "Ingest to Memory" (which writes one pre-formed memory), this proxies the
 * engine's Observe RPC (`POST /v1/projects/:projectId/memory/observe`): the
 * engine extracts, classifies, and stores however many memories are worth
 * keeping, and returns the ones it kept so downstream steps can iterate them.
 */
export const observeMemory = createAction({
  name: 'observe_memory',
  displayName: 'Observe to Memory',
  description:
    'Feed raw content to the memory engine — it extracts and stores multiple memories (returns the ones it kept).',
  props: {
    content: Property.LongText({
      displayName: 'Content',
      description:
        'Raw text to observe — the engine extracts and stores the memories worth keeping.',
      required: true,
    }),
    role: Property.ShortText({
      displayName: 'Role',
      description: 'Optional speaker role for the text (e.g. "user", "assistant", "system").',
      required: false,
    }),
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Optional attribution — the user this content is about.',
      required: false,
    }),
    agentId: Property.ShortText({
      displayName: 'Agent ID',
      description: 'Optional attribution — the agent that produced this content.',
      required: false,
    }),
    sessionId: Property.ShortText({
      displayName: 'Session ID',
      description: 'Optional conversation/session thread the content belongs to.',
      required: false,
    }),
    occurredAt: Property.ShortText({
      displayName: 'Occurred At',
      description:
        'Optional RFC3339 event time — when this happened in the world (defaults to now).',
      required: false,
    }),
  },
  async run(context) {
    const { content, role, userId, agentId, sessionId, occurredAt } =
      context.propsValue

    const body: Record<string, unknown> = { text: content }
    if (role) body['role'] = role
    if (userId) body['userId'] = userId
    if (agentId) body['agentId'] = agentId
    if (sessionId) body['sessionId'] = sessionId
    if (occurredAt) body['occurredAt'] = occurredAt

    // Self-auth from the engine execution context — no user connection.
    const result = await memmeshApiCall<ObserveResponse>({
      server: {
        apiUrl: context.server.apiUrl,
        token: context.server.token,
        projectId: context.project.id,
      },
      method: HttpMethod.POST,
      path: '/memory/observe',
      body,
    })

    return result
  },
})
