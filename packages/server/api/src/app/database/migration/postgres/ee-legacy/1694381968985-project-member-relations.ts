import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'
import { system } from '../../../../helper/system/system'

const UP_QUERIES = [
    `ALTER TABLE "project_member" ADD CONSTRAINT "fk_project_member_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    `ALTER TABLE "project_member" ADD CONSTRAINT "fk_project_member_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "project_member" DROP CONSTRAINT "fk_project_member_project_id"`,
    `ALTER TABLE "project_member" DROP CONSTRAINT "fk_project_member_user_id"`,
]

export class ProjectMemberRelations1694381968985 implements MigrationInterface {
    name = 'ProjectMemberRelations1694381968985'

    async up(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
        log.info('ProjectMemberRelations1694381968985: up completed')
    }

    async down(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
        log.info('ProjectMemberRelations1694381968985: down completed')
    }
}
