import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

export class AddMetadataFieldToFlowTemplates1744780800000 implements MigrationInterface {
    name = 'AddMetadataFieldToFlowTemplates1744780800000'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        await qr.query(`
            ALTER TABLE "flow_template"
            ADD "metadata" jsonb
        `)
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        await qr.query(`
            ALTER TABLE "flow_template" DROP COLUMN "metadata"
        `)
    }
}
