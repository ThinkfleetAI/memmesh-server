import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable, NullableEnum } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Imports / Sources — the data ingestion layer.
 *
 * A "Source" wraps an existing AppConnection (Shopify, HubSpot, Square…)
 * and binds it to a target entity in our model (customer | order | product).
 * The runner uses the underlying piece action (e.g. shopify.get_customers)
 * to pull a page of items, applies a field mapping that lives as JSON in
 * the api package (default) or as `mappingOverrides` on the source row
 * (per-tenant override), then upserts into the target entity table.
 */
export enum ImportTargetEntity {
    CUSTOMER = 'customer',
    ORDER = 'order',
    PRODUCT = 'product',
}

export enum ImportSchedule {
    MANUAL = 'manual',
    HOURLY = 'hourly',
    DAILY = 'daily',
    WEEKLY = 'weekly',
}

export enum ImportRunStatus {
    QUEUED = 'queued',
    RUNNING = 'running',
    COMPLETED = 'completed',
    FAILED = 'failed',
    PARTIAL = 'partial',
}

export enum ImportRunTrigger {
    MANUAL = 'manual',
    SCHEDULE = 'schedule',
    CSV_UPLOAD = 'csv_upload',
}

export const ImportFieldMapping = Type.Object({
    /** Dot-path into the response item. Omit/empty to inject a literal `default`. */
    path: Type.Optional(Type.String({ maxLength: 256 })),
    default: Type.Optional(Type.Unknown()),
    transform: Type.Optional(Type.String({ maxLength: 32 })),
})
export type ImportFieldMapping = Static<typeof ImportFieldMapping>

export const ImportMapping = Type.Object({
    fields: Type.Record(Type.String(), ImportFieldMapping),
    externalIdPath: Type.String({ maxLength: 256 }),
})
export type ImportMapping = Static<typeof ImportMapping>

export const ImportSource = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    pieceName: Type.String(),
    pieceVersion: Type.String(),
    actionName: Type.String(),
    targetEntity: Type.Enum(ImportTargetEntity),
    connectionId: Nullable(ApId),
    inputDefaults: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    responseItemsPath: Nullable(Type.String({ maxLength: 256 })),
    mappingOverrides: Nullable(ImportMapping),
    schedule: Type.Enum(ImportSchedule),
    enabled: Type.Boolean(),
    lastRunAt: Nullable(Type.String()),
    // `Nullable(Type.Enum(...))` doesn't work — Type.Enum emits anyOf
    // and `Nullable` only attaches `nullable: true` when there's a `type`
    // field. fast-json-stringify then crashes on the null value, returning
    // 500 from every GET /imports/sources and POST /auto-configure when
    // a row hasn't run yet. Use the NullableEnum helper built for enums.
    lastRunStatus: NullableEnum(Type.Enum(ImportRunStatus)),
    lastRunError: Nullable(Type.String()),
    nextRunAt: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
})
export type ImportSource = Static<typeof ImportSource>

export const CreateImportSourceRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    pieceName: Type.String({ minLength: 1, maxLength: 128 }),
    pieceVersion: Type.String({ minLength: 1, maxLength: 32 }),
    actionName: Type.String({ minLength: 1, maxLength: 128 }),
    targetEntity: Type.Enum(ImportTargetEntity),
    connectionId: Type.Optional(Nullable(ApId)),
    inputDefaults: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    responseItemsPath: Type.Optional(Nullable(Type.String({ maxLength: 256 }))),
    mappingOverrides: Type.Optional(Nullable(ImportMapping)),
    schedule: Type.Optional(Type.Enum(ImportSchedule)),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateImportSourceRequest = Static<typeof CreateImportSourceRequest>

export const UpdateImportSourceRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    connectionId: Type.Optional(Nullable(ApId)),
    inputDefaults: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    responseItemsPath: Type.Optional(Nullable(Type.String({ maxLength: 256 }))),
    mappingOverrides: Type.Optional(Nullable(ImportMapping)),
    schedule: Type.Optional(Type.Enum(ImportSchedule)),
    enabled: Type.Optional(Type.Boolean()),
})
export type UpdateImportSourceRequest = Static<typeof UpdateImportSourceRequest>

export const ImportRunErrorSample = Type.Object({
    externalId: Nullable(Type.String()),
    message: Type.String(),
    index: Type.Number(),
})
export type ImportRunErrorSample = Static<typeof ImportRunErrorSample>

export const ImportRun = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    sourceId: Nullable(ApId),
    targetEntity: Type.Enum(ImportTargetEntity),
    status: Type.Enum(ImportRunStatus),
    triggeredBy: Type.Enum(ImportRunTrigger),
    triggeredByUserId: Nullable(ApId),
    startedAt: Nullable(Type.String()),
    finishedAt: Nullable(Type.String()),
    rowsRead: Type.Number(),
    rowsCreated: Type.Number(),
    rowsUpdated: Type.Number(),
    rowsFailed: Type.Number(),
    errorSummary: Nullable(Type.String()),
    errorsSample: Nullable(Type.Array(ImportRunErrorSample)),
})
export type ImportRun = Static<typeof ImportRun>

export const ImportMappingDescriptor = Type.Object({
    pieceName: Type.String(),
    targetEntity: Type.Enum(ImportTargetEntity),
    mapping: ImportMapping,
})
export type ImportMappingDescriptor = Static<typeof ImportMappingDescriptor>
