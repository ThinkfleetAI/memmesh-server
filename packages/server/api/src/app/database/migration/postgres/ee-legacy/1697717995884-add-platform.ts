import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'
import { system } from '../../../../helper/system/system'

const UP_QUERIES = [
    `
            CREATE TABLE "platform" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "ownerId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "primaryColor" character varying NOT NULL,
                "logoIconUrl" character varying NOT NULL,
                "fullLogoUrl" character varying NOT NULL,
                "favIconUrl" character varying NOT NULL,
                CONSTRAINT "REL_94d6fd6494f0322c6f0e099141" UNIQUE ("ownerId"),
                CONSTRAINT "PK_c33d6abeebd214bd2850bfd6b8e" PRIMARY KEY ("id")
            )
        `,
    `
            ALTER TABLE "platform"
            ADD CONSTRAINT "fk_platform_user" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
        `,
]

const DOWN_QUERIES = [
    `
            ALTER TABLE "platform" DROP CONSTRAINT "fk_platform_user"
        `,
    `
            DROP TABLE "platform"
        `,
]

export class AddPlatform1697717995884 implements MigrationInterface {
    name = 'AddPlatform1697717995884'

    async up(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of UP_QUERIES) {
            await qr.query(sql)
        }
        log.info('AddPlatform1697717995884: up completed')
    }

    async down(qr: QueryRunner): Promise<void> {
        const log = system.globalLogger()
        if (isNotOneOfTheseEditions([ApEdition.CLOUD, ApEdition.ENTERPRISE])) return
        for (const sql of DOWN_QUERIES) {
            await qr.query(sql)
        }
        log.info('AddPlatform1697717995884: down completed')
    }
}
