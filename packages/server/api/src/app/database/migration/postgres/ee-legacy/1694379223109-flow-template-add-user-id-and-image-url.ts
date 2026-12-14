import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'
import { system } from '../../../../helper/system/system'

const UP_QUERIES = [
    `ALTER TABLE "flow_template" DROP COLUMN "pinnedOrder"`,
    `ALTER TABLE "flow_template" ADD "userId" character varying`,
    `ALTER TABLE "flow_template" ADD "imageUrl" character varying`,
    `ALTER TABLE "flow_template" DROP CONSTRAINT "fk_flow_template_project_id"`,
    `ALTER TABLE "flow_template" ALTER COLUMN "projectId" SET NOT NULL`,
    `ALTER TABLE "flow_template" ADD CONSTRAINT "fk_flow_template_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    `ALTER TABLE "flow_template" ADD CONSTRAINT "fk_flow_template_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "flow_template" DROP CONSTRAINT "fk_flow_template_user_id"`,
    `ALTER TABLE "flow_template" DROP CONSTRAINT "fk_flow_template_project_id"`,
    `ALTER TABLE "flow_template" ALTER COLUMN "projectId" DROP NOT NULL`,
    `ALTER TABLE "flow_template" ADD CONSTRAINT "fk_flow_template_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    `ALTER TABLE "flow_template" DROP COLUMN "imageUrl"`,
    `ALTER TABLE "flow_template" DROP COLUMN "userId"`,
    `ALTER TABLE "flow_template" ADD "pinnedOrder" integer`,
]

export class FlowTemplateAddUserIdAndImageUrl1694379223109 implements MigrationInterface {
    name = 'FlowTemplateAddUserIdAndImageUrl1694379223109'

    async up(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
        log.info('FlowTemplateAddUserIdAndImageUrl1694379223109: up completed')
    }

    async down(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
        log.info('FlowTemplateAddUserIdAndImageUrl1694379223109: down completed')
    }
}
