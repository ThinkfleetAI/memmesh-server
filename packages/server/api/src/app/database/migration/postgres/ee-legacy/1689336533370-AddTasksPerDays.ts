import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `ALTER TABLE "project_plan" ADD "tasksPerDay" integer`,
    `ALTER TABLE "project_plan" ALTER COLUMN "minimumPollingInterval" DROP DEFAULT`,
    `ALTER TABLE "project_plan" ALTER COLUMN "activeFlows" DROP DEFAULT`,
    `ALTER TABLE "project_plan" ALTER COLUMN "connections" DROP DEFAULT`,
    `ALTER TABLE "project_plan" ALTER COLUMN "teamMembers" DROP DEFAULT`,
    `ALTER TABLE "project_usage" ALTER COLUMN "activeFlows" DROP DEFAULT`,
    `ALTER TABLE "project_usage" ALTER COLUMN "connections" DROP DEFAULT`,
    `ALTER TABLE "project_usage" ALTER COLUMN "teamMembers" DROP DEFAULT`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "project_usage" ALTER COLUMN "teamMembers" SET DEFAULT '0'`,
    `ALTER TABLE "project_usage" ALTER COLUMN "connections" SET DEFAULT '0'`,
    `ALTER TABLE "project_usage" ALTER COLUMN "activeFlows" SET DEFAULT '0'`,
    `ALTER TABLE "project_plan" ALTER COLUMN "teamMembers" SET DEFAULT '1'`,
    `ALTER TABLE "project_plan" ALTER COLUMN "connections" SET DEFAULT '100'`,
    `ALTER TABLE "project_plan" ALTER COLUMN "activeFlows" SET DEFAULT '100'`,
    `ALTER TABLE "project_plan" ALTER COLUMN "minimumPollingInterval" SET DEFAULT '5'`,
    `ALTER TABLE "project_plan" DROP COLUMN "tasksPerDay"`,
]

export class AddTasksPerDays1689336533370 implements MigrationInterface {
    name = 'AddTasksPerDays1689336533370'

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
