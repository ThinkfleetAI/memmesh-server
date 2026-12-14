import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "project_usage" DROP COLUMN "activeFlows"`,
    `ALTER TABLE "project_usage" DROP COLUMN "connections"`,
    `ALTER TABLE "project_usage" DROP COLUMN "teamMembers"`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "project_usage" ADD "teamMembers" integer NOT NULL`,
    `ALTER TABLE "project_usage" ADD "connections" integer NOT NULL`,
    `ALTER TABLE "project_usage" ADD "activeFlows" integer NOT NULL`,
]

export class RemoveCalculatedMetrics1689806173642 implements MigrationInterface {
    name = 'RemoveCalculatedMetrics1689806173642'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
    }
}
