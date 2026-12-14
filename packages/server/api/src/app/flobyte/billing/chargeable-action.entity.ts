import { ChargeableAction } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'

export const ChargeableActionEntity = new EntitySchema<ChargeableAction>({
    name: 'chargeable_action',
    columns: {
        slug: {
            type: String,
            length: 100,
            primary: true,
        },
        displayName: {
            type: String,
            length: 255,
        },
        description: {
            type: 'text',
            nullable: true,
        },
        category: {
            type: String,
            length: 50,
        },
        unit: {
            type: String,
            length: 20,
        },
        vendorCostCents: {
            type: 'integer',
            default: 0,
        },
        retailCostCents: {
            type: 'integer',
            default: 0,
        },
        stripePriceId: {
            type: String,
            length: 255,
            nullable: true,
        },
        stripeMeterEventName: {
            type: String,
            length: 100,
            nullable: true,
        },
        enabled: {
            type: Boolean,
            default: true,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
        created: {
            type: 'timestamp with time zone',
            createDate: true,
        },
        updated: {
            type: 'timestamp with time zone',
            updateDate: true,
        },
    },
    indices: [
        { name: 'idx_chargeable_action_category', columns: ['category'] },
        { name: 'idx_chargeable_action_enabled', columns: ['enabled'] },
    ],
})
