import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'
import { system } from '../../../../helper/system/system'

const UP_QUERIES = [
    `ALTER TABLE "flow_template" ADD "projectId" character varying`,
    `ALTER TABLE "flow_template" ADD CONSTRAINT "fk_flow_template_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "flow_template" DROP CONSTRAINT "fk_flow_template_project_id"`,
    `ALTER TABLE "flow_template" DROP COLUMN "projectId"`,
]

export class AddProjectIdToTemplate1688083336934 implements MigrationInterface {
    name = 'AddProjectIdToTemplate1688083336934'

    async up(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
        log.info('AddProjectIdToTemplate1688083336934: up completed')
    }

    async down(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
        log.info('AddProjectIdToTemplate1688083336934: down completed')
    }
}
