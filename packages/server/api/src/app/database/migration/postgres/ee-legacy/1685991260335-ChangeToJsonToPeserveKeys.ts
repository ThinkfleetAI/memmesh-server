import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "piece_metadata" DROP COLUMN "actions"`,
    `ALTER TABLE "piece_metadata" ADD "actions" json NOT NULL`,
    `ALTER TABLE "piece_metadata" DROP COLUMN "triggers"`,
    `ALTER TABLE "piece_metadata" ADD "triggers" json NOT NULL`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "piece_metadata" DROP COLUMN "triggers"`,
    `ALTER TABLE "piece_metadata" ADD "triggers" jsonb NOT NULL`,
    `ALTER TABLE "piece_metadata" DROP COLUMN "actions"`,
    `ALTER TABLE "piece_metadata" ADD "actions" jsonb NOT NULL`,
]

export class ChangeToJsonToKeepKeysOrder1685991260335 implements MigrationInterface {
    name = 'ChangeToJsonToKeepKeysOrder1685991260335'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
    }
}
