import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "flow_template" DROP COLUMN "pinned"`,
    `ALTER TABLE "flow_template" ADD "pinnedOrder" integer`,
    `ALTER TABLE "flow_template" ALTER COLUMN "blogUrl" DROP NOT NULL`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "flow_template" ALTER COLUMN "blogUrl" SET NOT NULL`,
    `ALTER TABLE "flow_template" DROP COLUMN "pinnedOrder"`,
    `ALTER TABLE "flow_template" ADD "pinned" boolean NOT NULL`,
]

export class AddPinnedOrder1686154285890 implements MigrationInterface {
    name = 'AddPinnedOrder1686154285890'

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
