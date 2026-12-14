import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum DocumentTemplateType {
    PDF_FORM = 'PDF_FORM',
    EMAIL = 'EMAIL',
    DOCUMENT = 'DOCUMENT',
}

export enum DocumentTemplateCategory {
    INSURANCE = 'INSURANCE',
    FINANCE = 'FINANCE',
    LEGAL = 'LEGAL',
    GENERAL = 'GENERAL',
    HR = 'HR',
    SALES = 'SALES',
}

export const DocumentTemplateField = Type.Object({
    name: Type.String(),
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
    type: Type.Union([
        Type.Literal('string'),
        Type.Literal('number'),
        Type.Literal('date'),
        Type.Literal('boolean'),
        Type.Literal('email'),
        Type.Literal('phone'),
        Type.Literal('currency'),
    ]),
    required: Type.Boolean(),
    defaultValue: Type.Optional(Type.String()),
})
export type DocumentTemplateField = Static<typeof DocumentTemplateField>

export const DocumentTemplate = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    name: Type.String(),
    description: Type.String(),
    type: Type.Enum(DocumentTemplateType),
    category: Type.Enum(DocumentTemplateCategory),
    fields: Type.Array(DocumentTemplateField),
    content: Type.String(),
    fileUrl: Type.Optional(Type.String()),
    thumbnail: Type.Optional(Type.String()),
    version: Type.Number(),
    isSystem: Type.Boolean(),
})
export type DocumentTemplate = Static<typeof DocumentTemplate>

export const CreateDocumentTemplateRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Type.String(),
    type: Type.Enum(DocumentTemplateType),
    category: Type.Enum(DocumentTemplateCategory),
    fields: Type.Array(DocumentTemplateField),
    content: Type.String(),
    fileUrl: Type.Optional(Type.String()),
})
export type CreateDocumentTemplateRequest = Static<typeof CreateDocumentTemplateRequest>

export const UpdateDocumentTemplateRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1 })),
    description: Type.Optional(Type.String()),
    category: Type.Optional(Type.Enum(DocumentTemplateCategory)),
    fields: Type.Optional(Type.Array(DocumentTemplateField)),
    content: Type.Optional(Type.String()),
    fileUrl: Type.Optional(Type.String()),
})
export type UpdateDocumentTemplateRequest = Static<typeof UpdateDocumentTemplateRequest>

export const ListDocumentTemplatesRequest = Type.Object({
    type: Type.Optional(Type.Enum(DocumentTemplateType)),
    category: Type.Optional(Type.Enum(DocumentTemplateCategory)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    cursor: Type.Optional(Type.String()),
})
export type ListDocumentTemplatesRequest = Static<typeof ListDocumentTemplatesRequest>

export const FillDocumentTemplateRequest = Type.Object({
    templateId: ApId,
    fieldValues: Type.Record(Type.String(), Type.String()),
})
export type FillDocumentTemplateRequest = Static<typeof FillDocumentTemplateRequest>
