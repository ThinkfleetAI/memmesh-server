import { Brain, Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type BrainSchema = Brain & {
    project: Project
}

export const BrainEntity = new EntitySchema<BrainSchema>({
    name: 'brain',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        externalId: {
            type: String,
            nullable: false,
        },
        name: {
            type: String,
            nullable: false,
        },
        domain: {
            type: String,
            nullable: true,
        },
        brainInterface: {
            type: String,
            nullable: false,
        },
        version: {
            type: String,
            nullable: false,
        },
        // Archetype: 'knowledge' (default) | 'live'. Defaults keep every
        // pre-existing brain a knowledge brain.
        type: {
            type: String,
            nullable: false,
            default: 'knowledge',
        },
        // Only meaningful for a live brain; null otherwise.
        credentialMode: {
            type: String,
            nullable: true,
        },
        visibility: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        rightsAttested: {
            type: Boolean,
            nullable: false,
        },
        card: {
            type: 'jsonb',
            nullable: true,
        },
        // Pricing (MR-14) — first-class columns, because settlement aggregates
        // on them. Defaults keep every pre-existing brain FREE.
        pricingModel: {
            type: String,
            nullable: false,
            default: 'FREE',
        },
        pricePerCallMicros: {
            type: Number,
            nullable: true,
        },
        monthlyPriceCents: {
            type: Number,
            nullable: true,
        },
        // Per-brain LLM knowledge-graph extraction toggle. Nullable tri-state:
        // null = inherit the engine's global default; true/false = explicit
        // customer override. Only true meters EXTRACT_KG on the observe path.
        kgExtractionEnabled: {
            type: Boolean,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'brain_project_id',
            columns: ['projectId'],
            unique: false,
        },
        {
            name: 'brain_project_id_external_id',
            columns: ['projectId', 'externalId'],
            unique: true,
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})
