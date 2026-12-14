import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'

export enum DataCatalogSourceStatus {
    PENDING = 'PENDING',
    SCANNING = 'SCANNING',
    READY = 'READY',
    ERROR = 'ERROR',
}

export enum DataCatalogColumnType {
    STRING = 'STRING',
    NUMBER = 'NUMBER',
    BOOLEAN = 'BOOLEAN',
    DATE = 'DATE',
    TIMESTAMP = 'TIMESTAMP',
    JSON = 'JSON',
    ARRAY = 'ARRAY',
    BINARY = 'BINARY',
    OTHER = 'OTHER',
}

export enum EntityLinkStatus {
    AUTO = 'auto',
    CONFIRMED = 'confirmed',
    REJECTED = 'rejected',
}

export enum EntityLinkMethod {
    EMBEDDING = 'embedding',
    VALUE_OVERLAP = 'value_overlap',
    TYPE_MATCH = 'type_match',
    MANUAL = 'manual',
    EMAIL_FIELD_MATCH = 'email_field_match',
    NAME_SIMILARITY = 'name_similarity',
    ID_PATTERN = 'id_pattern',
    EXACT_NAME_MATCH = 'exact_name_match',
    TYPE_DESCRIPTION_MATCH = 'type_description_match',
}

export enum DataRelationshipType {
    FOREIGN_KEY = 'fk',
    ENTITY_MATCH = 'entity_match',
    MANUAL = 'manual',
}

export const DataCatalogSource = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    connectionId: Type.Union([Type.String(), Type.Null()]),
    connectionName: Type.String(),
    providerId: Type.String(),
    dbType: Type.String(),
    databaseName: Type.String(),
    schema: Type.Union([Type.String(), Type.Null()]),
    status: Type.Enum(DataCatalogSourceStatus),
    lastScannedAt: Type.Union([Type.String(), Type.Null()]),
    tableCount: Type.Number(),
    columnCount: Type.Number(),
    errorMessage: Type.Union([Type.String(), Type.Null()]),
})
export type DataCatalogSource = Static<typeof DataCatalogSource>

export const DataCatalogColumn = Type.Object({
    ...BaseModelSchema,
    sourceId: Type.String(),
    projectId: Type.String(),
    tableName: Type.String(),
    columnName: Type.String(),
    dataType: Type.Enum(DataCatalogColumnType),
    rawType: Type.String(),
    nullable: Type.Boolean(),
    isPrimaryKey: Type.Boolean(),
    isForeignKey: Type.Boolean(),
    foreignKeyTarget: Type.Union([Type.String(), Type.Null()]),
    sampleValues: Type.Union([Type.Array(Type.String()), Type.Null()]),
    distinctCount: Type.Union([Type.Number(), Type.Null()]),
    nullPercent: Type.Union([Type.Number(), Type.Null()]),
    semanticDescription: Type.Union([Type.String(), Type.Null()]),
})
export type DataCatalogColumn = Static<typeof DataCatalogColumn>

export const DataEntityLink = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    sourceAColumnId: Type.String(),
    sourceBColumnId: Type.String(),
    confidence: Type.Number(),
    status: Type.Enum(EntityLinkStatus),
    method: Type.Enum(EntityLinkMethod),
    valueOverlapPercent: Type.Union([Type.Number(), Type.Null()]),
    notes: Type.Union([Type.String(), Type.Null()]),
})
export type DataEntityLink = Static<typeof DataEntityLink>

export const DataRelationship = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    fromSourceId: Type.String(),
    fromTableName: Type.String(),
    fromColumnName: Type.String(),
    toSourceId: Type.String(),
    toTableName: Type.String(),
    toColumnName: Type.String(),
    relationshipType: Type.Enum(DataRelationshipType),
    confidence: Type.Number(),
    entityLinkId: Type.Union([Type.String(), Type.Null()]),
})
export type DataRelationship = Static<typeof DataRelationship>
