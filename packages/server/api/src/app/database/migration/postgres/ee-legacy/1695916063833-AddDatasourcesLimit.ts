import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

export class AddDatasourcesLimit1695916063833 implements MigrationInterface {
    name = 'AddDatasourcesLimit1695916063833'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        await qr.query(`ALTER TABLE "project_plan" ADD "datasources" integer NOT NULL DEFAULT 1`)
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        await qr.query(`ALTER TABLE "project_plan" DROP COLUMN "datasources"`)
    }
}
