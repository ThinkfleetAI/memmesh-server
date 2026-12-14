import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "project_plan" ADD "minimumPollingInterval" integer NOT NULL DEFAULT 5`,
    `ALTER TABLE "project_plan" ADD "activeFlows" integer NOT NULL DEFAULT 100`,
    `ALTER TABLE "project_plan" ADD "connections" integer NOT NULL DEFAULT 100`,
    `ALTER TABLE "project_plan" ADD "teamMembers" integer NOT NULL DEFAULT 1`,
    `ALTER TABLE "project_usage" ADD "activeFlows" integer NOT NULL DEFAULT 0`,
    `ALTER TABLE "project_usage" ADD "connections" integer NOT NULL DEFAULT 0`,
    `ALTER TABLE "project_usage" ADD "teamMembers" integer NOT NULL DEFAULT 0`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "project_usage" DROP COLUMN "teamMembers"`,
    `ALTER TABLE "project_usage" DROP COLUMN "connections"`,
    `ALTER TABLE "project_usage" DROP COLUMN "activeFlows"`,
    `ALTER TABLE "project_plan" DROP COLUMN "teamMembers"`,
    `ALTER TABLE "project_plan" DROP COLUMN "connections"`,
    `ALTER TABLE "project_plan" DROP COLUMN "activeFlows"`,
    `ALTER TABLE "project_plan" DROP COLUMN "minimumPollingInterval"`,
]

export class AddBillingParameters1688739844617 implements MigrationInterface {
    name = 'AddBillingParameters1688739844617'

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
