import { KnowledgeBaseAccessEvent } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

export type KnowledgeBaseAccessEventSchema = KnowledgeBaseAccessEvent

/**
 * `knowledge_base_access_event` — who asked what, which documents answered, and
 * which were withheld and why.
 *
 * This is a product surface, not a log file: it is what lets a company see how
 * its knowledge is actually used ("show me every answer that used this
 * document") and what makes the negative provable ("this contractor's assistant
 * never saw the M&A folder"). The withheld columns are the half that does the
 * second job — a log of successes alone cannot prove an absence.
 *
 * No foreign keys to `knowledge_base` or `knowledge_base_document`: an audit
 * record must outlive the thing it describes, and a cascading delete would
 * erase exactly the history an auditor came for.
 */
export const KnowledgeBaseAccessEventEntity = new EntitySchema<KnowledgeBaseAccessEventSchema>({
    name: 'knowledge_base_access_event',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        brainId: {
            ...ApIdSchema,
            nullable: true,
        },
        knowledgeBaseId: ApIdSchema,
        principalId: {
            type: String,
            nullable: true,
        },
        principalType: {
            type: String,
            nullable: false,
            default: '\'USER\'',
        },
        action: {
            type: String,
            nullable: false,
        },
        query: {
            type: 'text',
            nullable: true,
        },
        grantedDocumentIds: {
            type: 'jsonb',
            nullable: true,
        },
        grantedChunkIds: {
            type: 'jsonb',
            nullable: true,
        },
        withheldDocumentIds: {
            type: 'jsonb',
            nullable: true,
        },
        withheldReason: {
            type: String,
            nullable: true,
        },
        resultCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        latencyMs: {
            type: Number,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_kb_access_kb_created',
            columns: ['knowledgeBaseId', 'created'],
        },
        {
            name: 'idx_kb_access_principal_created',
            columns: ['principalId', 'created'],
        },
    ],
})
