import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "flow_template" ADD "pinned" boolean NOT NULL`,
    `ALTER TABLE "flow_template" ADD "blogUrl" character varying NOT NULL`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "flow_template" DROP COLUMN "blogUrl"`,
    `ALTER TABLE "flow_template" DROP COLUMN "pinned"`,
]

export class AddPinnedAndBlogUrlToTemplates1686133672743 implements MigrationInterface {
    name = 'AddPinnedAndBlogUrlToTemplates1686133672743'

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
