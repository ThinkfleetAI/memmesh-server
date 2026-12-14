import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `CREATE TABLE "referal" ("id" character varying(21) NOT NULL, "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "referredUserId" character varying(21) NOT NULL, "referringUserId" character varying(21) NOT NULL, CONSTRAINT "PK_567787298ed6c13527df7887096" PRIMARY KEY ("id"))`,
    `CREATE UNIQUE INDEX "idx_referral_referring_user_id" ON "referal" ("referredUserId", "referringUserId") `,
    `ALTER TABLE "referal" ADD CONSTRAINT "fk_referral_referred_user_id" FOREIGN KEY ("referredUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    `ALTER TABLE "referal" ADD CONSTRAINT "fk_referral_referring_user_id" FOREIGN KEY ("referringUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
]

const DOWN_QUERIES = [
    `ALTER TABLE "referal" DROP CONSTRAINT "fk_referral_referring_user_id"`,
    `ALTER TABLE "referal" DROP CONSTRAINT "fk_referral_referred_user_id"`,
    `DROP INDEX "idx_referral_referring_user_id"`,
    `DROP TABLE "referal"`,
]

export class AddReferral1690459469381 implements MigrationInterface {
    name = 'AddReferral1690459469381'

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
