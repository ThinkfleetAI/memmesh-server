import { MigrationInterface, QueryRunner } from 'typeorm'
import { ApEdition } from '@activepieces/shared'
import { isNotOneOfTheseEditions } from '../../../../database/database-common'

const UP_QUERIES = [
    `CREATE TABLE "flow_template" ("id" character varying(21) NOT NULL, "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "name" character varying NOT NULL, "description" character varying NOT NULL, "template" jsonb NOT NULL, "tags" character varying array NOT NULL, "pieces" character varying array NOT NULL, CONSTRAINT "PK_fcacbf8776a0a3337eb8eca7478" PRIMARY KEY ("id"))`,
    `CREATE INDEX "idx_flow_template_tags" ON "flow_template" ("tags") `,
    `CREATE INDEX "idx_flow_template_pieces" ON "flow_template" ("pieces") `,
]

const DOWN_QUERIES = [
    `DROP INDEX "idx_flow_template_pieces"`,
    `DROP INDEX "idx_flow_template_tags"`,
    `DROP TABLE "flow_template"`,
]

export class AddTemplates1685538145476 implements MigrationInterface {
    name = 'AddTemplates1685538145476'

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
