import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "project_plan" RENAME COLUMN "name" TO "flowPlanName"`,
    `ALTER TABLE "project_plan" ADD "botPlanName" character varying NOT NULL DEFAULT 'free'`,
    `ALTER TABLE "project_plan" ADD "bots" integer NOT NULL DEFAULT 1`,
    `ALTER TABLE "project_plan" ADD "datasourcesSize" integer NOT NULL DEFAULT 10485760`,
    `ALTER TABLE "project_usage" ADD "datasourcesSize" integer NOT NULL DEFAULT '0'`,
    `ALTER TABLE "project_usage" ADD "bots" integer NOT NULL DEFAULT '0'`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "project_usage" DROP COLUMN "bots"`,
    `ALTER TABLE "project_usage" DROP COLUMN "datasourcesSize"`,
    `ALTER TABLE "project_plan" DROP COLUMN "datasourcesSize"`,
    `ALTER TABLE "project_plan" DROP COLUMN "bots"`,
    `ALTER TABLE "project_plan" DROP COLUMN "botPlanName"`,
    `ALTER TABLE "project_plan" DROP COLUMN "flowPlanName"`,
    `ALTER TABLE "project_plan" ADD "name" character varying NOT NULL`,
]

export class ModifyBilling1694902537045 implements MigrationInterface {
    name = 'ModifyBilling1694902537045'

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
