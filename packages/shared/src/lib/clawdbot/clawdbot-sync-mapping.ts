import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum SyncMappingStatus {
    SYNCED = 'synced',
    PENDING_OUTBOUND = 'pending_outbound',
    PENDING_INBOUND = 'pending_inbound',
    CONFLICT = 'conflict',
    ERROR = 'error',
}

export const SyncMapping = Type.Object({
    ...BaseModelSchema,
    integrationId: ApId,
    crewProjectId: ApId,
    taskId: ApId,
    externalId: Type.String(),
    externalSource: Type.String(),
    status: Type.Enum(SyncMappingStatus),
    lastSyncedAt: Nullable(Type.String()),
    lastExternalUpdate: Nullable(Type.String()),
    lastInternalUpdate: Nullable(Type.String()),
    syncError: Nullable(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
})
export type SyncMapping = Static<typeof SyncMapping>
