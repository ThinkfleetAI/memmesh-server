import { AppSystemProp } from '@activepieces/server-shared'
import { ContactEventType } from '@activepieces/shared'
import { system } from '../helper/system/system'

/**
 * Lattice — per-deployment event-type configuration.
 *
 * The extractor needs to know which ContactEventType values count as
 * "a purchase," "an engagement signal," and "an outbound send."
 * Hardcoding those was fine for v1 (commerce-style projects with
 * the standard `purchase` / `campaign_*` / `interaction` taxonomy)
 * but wrong for verticals with different event vocabularies — a SaaS
 * tracks LOGIN + FEATURE_USED, a B2B operator tracks DEAL_CLOSED,
 * etc.
 *
 * v1 of this config (PR 12): env-var driven. Operators set
 * `AP_LATTICE_PURCHASE_EVENT_TYPES=purchase,deal_closed` etc on the
 * api configmap. Defaults preserve current behavior so deployments
 * without overrides see no change.
 *
 * v2 (future PR): per-project config stored in a dedicated entity,
 * editable via the operator UI. The function shape here stays the
 * same — the per-project lookup will replace the env-var path
 * transparently.
 */

const DEFAULT_PURCHASE_EVENT_TYPES: ContactEventType[] = [
    ContactEventType.PURCHASE,
]

const DEFAULT_ENGAGEMENT_EVENT_TYPES: ContactEventType[] = [
    ContactEventType.CAMPAIGN_REDEEMED,
    ContactEventType.INTERACTION,
]

const DEFAULT_SENT_EVENT_TYPES: ContactEventType[] = [
    ContactEventType.CAMPAIGN_SENT,
]

export interface LatticeEventTypeConfig {
    /** Drives recurring / day-of-week / time-of-day / product-pref /
     *  bundle algorithms. Typical: PURCHASE. */
    purchaseEventTypes: ContactEventType[]
    /** Drives send-time-preference algorithm. Typical: CAMPAIGN_REDEEMED
     *  + INTERACTION (anything where the contact actively engaged). */
    engagementEventTypes: ContactEventType[]
    /** Drives channel-preference algorithm. Typical: CAMPAIGN_SENT
     *  (the denominator for redemption-rate). */
    sentEventTypes: ContactEventType[]
}

export const latticeConfigService = {
    /**
     * Returns the event-type configuration for a given project.
     * `projectId` is accepted but currently ignored (env-var only) —
     * the parameter exists so callers don't change when v2 lands.
     */
    getEventTypes(_projectId: string): LatticeEventTypeConfig {
        return {
            purchaseEventTypes: parseEventTypeList(
                system.get(AppSystemProp.LATTICE_PURCHASE_EVENT_TYPES),
                DEFAULT_PURCHASE_EVENT_TYPES,
            ),
            engagementEventTypes: parseEventTypeList(
                system.get(AppSystemProp.LATTICE_ENGAGEMENT_EVENT_TYPES),
                DEFAULT_ENGAGEMENT_EVENT_TYPES,
            ),
            sentEventTypes: parseEventTypeList(
                system.get(AppSystemProp.LATTICE_SENT_EVENT_TYPES),
                DEFAULT_SENT_EVENT_TYPES,
            ),
        }
    },
}

function parseEventTypeList(
    raw: string | undefined,
    fallback: ContactEventType[],
): ContactEventType[] {
    if (!raw || raw.trim().length === 0) return fallback
    const known = new Set<string>(Object.values(ContactEventType))
    const parsed = raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0)
        .filter((s) => known.has(s)) as ContactEventType[]
    // Empty after filtering = config typo → fall back rather than
    // silently pulling zero events. The audit log surfaces the
    // misconfiguration via "extracted 0 patterns" telemetry.
    return parsed.length > 0 ? parsed : fallback
}
