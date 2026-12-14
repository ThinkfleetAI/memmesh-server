import {
  createTrigger,
  TriggerStrategy,
  Property,
} from '@activepieces/pieces-framework'
import {
  DedupeStrategy,
  HttpMethod,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common'
import { CustomAuthConnectionValue, MemoryEventType, MEMORY_EVENT_TYPE_META } from '@activepieces/shared'
import { memmeshApiCall, MemmeshServer } from '../common'

/**
 * All memory event types the On-Memory-Event trigger can react to — the full
 * engine taxonomy (behavior, risk, predictions, consent, observations,
 * lifecycle, knowledge graph), sourced from MemoryEventType +
 * MEMORY_EVENT_TYPE_META in @activepieces/shared so the dropdown stays in step
 * with the engine. Options are in category order; labels are descriptive so
 * users don't have to know the raw strings.
 */
const EVENT_TYPE_OPTIONS = Object.values(MemoryEventType).map((value) => ({
  label: MEMORY_EVENT_TYPE_META[value]?.label ?? value,
  value,
}))

type MemoryEvent = {
  id: string
  eventType: string
  subject: { kind: string; externalId: string } | null
  severity: string | null
  payload: unknown
  sourceMemoryIds: string[]
  sourcePatternId: string | null
  emittedByPack: string | null
  occurredAt: string
}

/**
 * pollingHelper's generic constrains `auth` to a connection-value type. This
 * piece has NO connection — it self-authenticates from the engine context — but
 * pollingHelper is the only thing that threads a per-hook value into `items`, so
 * we smuggle the derived {apiUrl, token, projectId} through the `auth` slot,
 * typed as a CustomAuthConnectionValue to satisfy the generic and cast back to
 * MemmeshServer inside `items`. (Same shape the original CUSTOM_AUTH piece used.)
 */
type MemmeshServerAuth = CustomAuthConnectionValue<MemmeshServer>

/**
 * The polling trigger context type does not declare `server`/`project`, but the
 * AP engine populates both on every trigger hook (onEnable/onDisable/test/run) at
 * runtime — see engine trigger-helper. Read them via this cast.
 */
type TriggerServerContext = {
  server: { apiUrl: string; token: string }
  project: { id: string }
}

function serverAuth(context: unknown): MemmeshServerAuth {
  const ctx = context as TriggerServerContext
  return {
    apiUrl: ctx.server.apiUrl,
    token: ctx.server.token,
    projectId: ctx.project.id,
  } as unknown as MemmeshServerAuth
}

/**
 * Poll the project's memory event log. The engine emits events as memory is
 * ingested, classified, consolidated, or a pattern fires — this trigger turns
 * each new event into a flow run, so you can react to what the brain learns
 * (e.g. call an external system when a pattern fires). Dedupe is TIMEBASED on
 * `occurredAt`; the last-seen timestamp becomes the next `since`.
 */
const polling: Polling<MemmeshServerAuth, { eventTypes?: string[] }> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS }) => {
    const server = auth as unknown as MemmeshServer
    const queryParams: Record<string, string> = { limit: '100' }
    if (lastFetchEpochMS) {
      queryParams['since'] = new Date(lastFetchEpochMS).toISOString()
    }
    if (propsValue.eventTypes && propsValue.eventTypes.length > 0) {
      queryParams['eventTypes'] = propsValue.eventTypes.join(',')
    }
    const events = await memmeshApiCall<MemoryEvent[]>({
      server,
      method: HttpMethod.GET,
      path: '/memory-events',
      queryParams,
    })
    return events.map((event) => ({
      epochMilliSeconds: Date.parse(event.occurredAt),
      data: event,
    }))
  },
}

export const onMemoryEvent = createTrigger({
  name: 'on_memory_event',
  displayName: 'On Memory Event',
  description:
    'Fires when the memory brain emits a new event (ingest, classification, consolidation, pattern fired).',
  type: TriggerStrategy.POLLING,
  props: {
    eventTypes: Property.StaticMultiSelectDropdown({
      displayName: 'Event Types',
      description:
        'Which memory events should start this flow. Leave empty to match every event type.',
      required: false,
      options: { options: EVENT_TYPE_OPTIONS },
    }),
  },
  sampleData: {
    id: 'evt_01HZY0000000000000000000',
    eventType: 'pattern.emerged',
    subject: { kind: 'contact', externalId: 'user-123' },
    severity: 'info',
    payload: { detail: 'example event payload' },
    sourceMemoryIds: ['mem_01HZ...'],
    sourcePatternId: null,
    emittedByPack: null,
    occurredAt: '2026-07-28T00:00:00.000Z',
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, {
      store: context.store,
      auth: serverAuth(context),
      propsValue: context.propsValue,
    })
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, {
      store: context.store,
      auth: serverAuth(context),
      propsValue: context.propsValue,
    })
  },
  async run(context) {
    return pollingHelper.poll(polling, {
      store: context.store,
      auth: serverAuth(context),
      propsValue: context.propsValue,
      files: context.files,
    })
  },
  async test(context) {
    return pollingHelper.test(polling, {
      store: context.store,
      auth: serverAuth(context),
      propsValue: context.propsValue,
      files: context.files,
    })
  },
})
