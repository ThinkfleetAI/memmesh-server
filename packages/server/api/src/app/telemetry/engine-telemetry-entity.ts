import { EntitySchema } from 'typeorm'

import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

/**
 * One anonymous engine telemetry event.
 *
 * ## What this table may hold
 *
 * Utilisation metadata only. The engine's `memory-telemetry` crate makes this
 * structural rather than a policy: its event type has no free-form string
 * field a caller can fill, so there is no field here that could receive a
 * memory body, a search query, a secret name, a file path or a project name.
 * The columns below mirror that schema one-for-one, and nothing accepts
 * arbitrary text.
 *
 * ## Two identifiers, and why one of them is nullable
 *
 * `installId` is a random UUIDv4 the device minted. It is not derived from the
 * machine, so it carries nothing about it.
 *
 * `customerId` is null until the install activates a licence. Before that the
 * install is unlinkable; after it there is a commercial relationship, and the
 * consent notice shown at first run says exactly that. The nullability is the
 * schema-level record of that promise.
 *
 * ## GDPR
 *
 * `installId` linked to an activated `customerId` is personal data. Lawful
 * basis is consent — opt-in on the device, withdrawable via four independent
 * switches. Erasure is `POST /v1/telemetry/erase`, which deletes by
 * `installId` and is reachable without an account, because the person
 * exercising the right may well have uninstalled by then.
 */
export type EngineTelemetryEventRow = {
    id: string
    created: string
    updated: string
    /** Wire schema version the device sent. Lets a later shape change be
     *  migrated rather than guessed at. */
    schemaVersion: number
    /** Random UUIDv4 minted by the device. Not derived from the machine. */
    installId: string
    /** Billing customer id. Null until the install activates a licence. */
    customerId: string | null
    /** Event name from the engine's closed set. */
    name: string
    /** When it happened on the device. Distinct from `created`, which is when
     *  it reached us — a device that was offline for a week reports both, and
     *  conflating them would make retention analysis wrong. */
    occurredAt: string
    engineVersion: string
    os: string
    arch: string
    tier: string
    toolCount: number
    /** Which AI tools, from the engine's closed `ToolId` set. */
    tools: string[]
    /** Coarse bucket, never the exact count — an exact memory count is a
     *  surprisingly good fingerprint. */
    memoryCountBucket: string
    daysSinceInstall: number
}

export const EngineTelemetryEventEntity = new EntitySchema<EngineTelemetryEventRow>({
    name: 'engine_telemetry_event',
    columns: {
        ...BaseColumnSchemaPart,
        schemaVersion: { type: Number, nullable: false, default: 1 },
        installId: { type: String, length: 64, nullable: false },
        customerId: { ...ApIdSchema, nullable: true },
        name: { type: String, length: 64, nullable: false },
        occurredAt: { type: 'timestamp with time zone', nullable: false },
        engineVersion: { type: String, length: 32, nullable: false },
        os: { type: String, length: 32, nullable: false },
        arch: { type: String, length: 32, nullable: false },
        tier: { type: String, length: 32, nullable: false, default: 'free' },
        toolCount: { type: Number, nullable: false, default: 0 },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        tools: { type: 'jsonb', nullable: false, default: [] as any },
        memoryCountBucket: { type: String, length: 32, nullable: false, default: 'zero' },
        daysSinceInstall: { type: Number, nullable: false, default: 0 },
    },
    indices: [
        // The funnel query: everything an install ever did, in order.
        {
            name: 'idx_engine_telemetry_install',
            columns: ['installId', 'occurredAt'],
        },
        // Erasure by install id, and the "which installs belong to this
        // customer" join once they have activated.
        {
            name: 'idx_engine_telemetry_customer',
            columns: ['customerId', 'occurredAt'],
        },
        // Counting one milestone across all installs.
        {
            name: 'idx_engine_telemetry_name',
            columns: ['name', 'occurredAt'],
        },
    ],
})
