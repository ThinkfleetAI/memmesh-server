import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

export class MakeStripeSubscriptionNullable1685053959806 implements MigrationInterface {
    name = 'MakeStripeSubscriptionNullable1685053959806'

    async up(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        await qr.query(`ALTER TABLE "project_plan" ALTER COLUMN "stripeSubscriptionId" DROP NOT NULL`)
    }

    async down(qr: QueryRunner): Promise<void> {
        if (isNotOneOfTheseEditions([ApEdition.ENTERPRISE, ApEdition.CLOUD])) return
        await qr.query(`ALTER TABLE "project_plan" ADD "name" character varying NOT NULL`)
    }
}
