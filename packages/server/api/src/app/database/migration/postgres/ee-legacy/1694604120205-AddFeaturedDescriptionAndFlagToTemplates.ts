import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "flow_template" ADD "isFeatured" boolean`,
    `ALTER TABLE "flow_template" ADD "featuredDescription" character varying`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "flow_template" DROP COLUMN "featuredDescription"`,
    `ALTER TABLE "flow_template" DROP COLUMN "isFeatured"`,
]

export class AddFeaturedDescriptionAndFlagToTemplates1694604120205 implements MigrationInterface {
    name = 'AddFeaturedDescriptionAndFlagToTemplates1694604120205'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
    }
}
