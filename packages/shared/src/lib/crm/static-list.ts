import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Static List — a named, persistent set of Customer IDs. Operators
 * create these by saving a segment, by importing a CSV, or by adding
 * customers manually. Campaigns can target a static list directly via
 * the CUSTOMER_LIST audience type.
 *
 * StaticList rows hold the metadata; membership lives in static_list_member
 * to keep large lists efficient (50k members shouldn't load the parent row).
 */

export enum StaticListSource {
    /** Operator manually picked customers in the UI. */
    MANUAL = 'manual',
    /** CSV import wizard (field-mapped → Customer upsert → list created). */
    CSV_IMPORT = 'csv_import',
    /** Snapshot of a segment — taken at a moment in time, then frozen so
     *  re-running a campaign next month doesn't pick up new customers. */
    SEGMENT_SNAPSHOT = 'segment_snapshot',
}

export const StaticListConsentMetadata = Type.Object({
    /** Operator's attestation at import: do these contacts have express
     *  consent for email marketing? Default true (CAN-SPAM is opt-out).
     *  When false, all imported contacts get an EMAIL opt-out auto-set
     *  with reason NO_CONSENT_AT_IMPORT. */
    emailConsent: Type.Boolean(),
    /** Operator's attestation at import: TCPA-compliant prior express
     *  written consent for SMS marketing? Default false (TCPA is opt-in).
     *  When false, all imported contacts get an SMS opt-out auto-set
     *  with reason NO_CONSENT_AT_IMPORT. */
    smsConsent: Type.Boolean(),
    /** Free-text on the import: "trade show booth opt-in form, 2026-04-15". */
    consentSource: Nullable(Type.String()),
})
export type StaticListConsentMetadata = Static<typeof StaticListConsentMetadata>

export const StaticListImportMetadata = Type.Object({
    csvFilename: Type.String(),
    csvRowCount: Type.Number(),
    /** Operator's column → Customer-field mapping at import time. */
    fieldMapping: Type.Record(Type.String(), Type.String()),
    consent: StaticListConsentMetadata,
    /** How many rows merged into existing customers vs created new ones. */
    upsertStats: Type.Object({
        merged: Type.Number(),
        created: Type.Number(),
        skipped: Type.Number(),
    }),
})
export type StaticListImportMetadata = Static<typeof StaticListImportMetadata>

export const StaticList = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    source: Type.Enum(StaticListSource),
    /** Cached count, kept in sync by the membership writer. Avoids COUNT(*)
     *  queries on every list-load. */
    memberCount: Type.Number(),
    /** When source is CSV_IMPORT, holds StaticListImportMetadata.
     *  When source is SEGMENT_SNAPSHOT, holds the original segment filter.
     *  When source is MANUAL, null. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    createdByUserId: Nullable(ApId),
})
export type StaticList = Static<typeof StaticList>

export const StaticListMember = Type.Object({
    ...BaseModelSchema,
    staticListId: ApId,
    customerId: ApId,
})
export type StaticListMember = Static<typeof StaticListMember>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateStaticListRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    description: Type.Optional(Nullable(Type.String())),
    source: Type.Enum(StaticListSource),
    customerIds: Type.Optional(Type.Array(ApId)),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateStaticListRequest = Static<typeof CreateStaticListRequest>

export const UpdateStaticListRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    description: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateStaticListRequest = Static<typeof UpdateStaticListRequest>
