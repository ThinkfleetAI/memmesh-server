import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../../database/database-common'

export type ProjectCompliancePackRow = {
    id: string
    created: string
    updated: string
    platformId: string
    projectId: string
    packId: string
    enabled: boolean
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    config: Record<string, any>
    enabledByUserId: string | null
}

export const ProjectCompliancePackEntity = new EntitySchema<ProjectCompliancePackRow>({
    name: 'project_compliance_pack',
    columns: {
        id: { ...ApIdSchema, primary: true },
        created: { type: 'timestamp with time zone', createDate: true },
        updated: { type: 'timestamp with time zone', updateDate: true },
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        packId: { type: 'text', nullable: false },
        enabled: { type: Boolean, nullable: false, default: true },
        config: { type: 'jsonb', nullable: false, default: {} },
        enabledByUserId: { ...ApIdSchema, nullable: true },
    },
    indices: [
        { name: 'idx_project_compliance_pack_unique', columns: ['projectId', 'packId'], unique: true },
        { name: 'idx_project_compliance_pack_lookup', columns: ['projectId', 'enabled'] },
    ],
})
