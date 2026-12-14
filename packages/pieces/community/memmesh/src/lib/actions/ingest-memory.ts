import { createAction, Property } from '@activepieces/pieces-framework'
import { HttpMethod } from '@activepieces/pieces-common'
import { memmeshApiCall } from '../common'

type BulkIngestResponse = {
  requested: number
  saved: number
  failed: number
  errors?: { index: number; message: string }[]
}

/**
 * Push a memory item into a project's brain. Backed by the durable bulk-ingest
 * route (`POST /v1/projects/:projectId/memory/bulk`) with a single item — it runs
 * through the same scope/impact/status classification and durable-write path as
 * every other memory write, and counts against the project's quota.
 */
export const ingestMemory = createAction({
  name: 'ingest_memory',
  displayName: 'Ingest to Memory',
  description:
    'Write a memory item into a MemMesh brain — turn an incoming event/record into durable memory.',
  props: {
    content: Property.LongText({
      displayName: 'Content',
      description: 'The text to remember.',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      description:
        'What kind of memory this is. Choose "Auto" to let the engine infer the type from the content.',
      required: true,
      defaultValue: 'auto',
      options: {
        options: [
          { label: 'Auto — let the engine classify', value: 'auto' },
          { label: 'Observation', value: 'observation' },
          { label: 'Fact', value: 'fact' },
          { label: 'Event', value: 'event' },
          { label: 'Preference', value: 'preference' },
          { label: 'Insight', value: 'insight' },
          { label: 'Rule', value: 'rule' },
          { label: 'Correction', value: 'correction' },
          { label: 'Summary', value: 'summary' },
        ],
      },
    }),
    category: Property.ShortText({
      displayName: 'Category',
      description: 'Optional grouping label (free text).',
      required: false,
    }),
    importance: Property.Number({
      displayName: 'Importance',
      description: 'Optional 1–10 weight (defaults to 5).',
      required: false,
    }),
    metadata: Property.Object({
      displayName: 'Metadata',
      description: 'Optional structured metadata attached to the memory.',
      required: false,
    }),
  },
  async run(context) {
    const { content, type, category, importance, metadata } = context.propsValue

    const item: Record<string, unknown> = {
      content,
      source: 'manual',
    }
    // 'auto' (the default) omits type so the engine classifies it from content.
    if (type && type !== 'auto') item['type'] = type
    if (category) item['category'] = category
    if (importance !== undefined && importance !== null) item['importance'] = importance
    if (metadata && Object.keys(metadata).length > 0) item['metadata'] = metadata

    // Self-auth from the engine execution context — no user connection.
    const result = await memmeshApiCall<BulkIngestResponse>({
      server: {
        apiUrl: context.server.apiUrl,
        token: context.server.token,
        projectId: context.project.id,
      },
      method: HttpMethod.POST,
      path: '/memory/bulk',
      body: { items: [item] },
    })

    return result
  },
})
