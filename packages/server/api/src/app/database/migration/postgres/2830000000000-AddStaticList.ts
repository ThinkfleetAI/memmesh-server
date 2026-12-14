import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Static List — named, persistent set of Customer IDs. Operators create
 * these by saving a segment, importing a CSV, or hand-picking. Targeted
 * by Campaigns via the CUSTOMER_LIST audience.
 *
 * Membership lives in its own table so a 50k-member list doesn't blow
 * the parent row up.
 */
export class AddStaticList2830000000000 implements MigrationInterface {
    name = 'AddStaticList2830000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "static_list" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "description" text,
                "source" varchar(32) NOT NULL,
                "memberCount" integer NOT NULL DEFAULT 0,
                "metadata" jsonb,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_static_list" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_static_list_project"
            ON "static_list" ("projectId")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "static_list_member" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "staticListId" varchar(21) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                CONSTRAINT "pk_static_list_member" PRIMARY KEY ("id")
            )
        `)
        // Enforces "one row per (list, customer)" — re-adding is a no-op.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_static_list_member_list_customer"
            ON "static_list_member" ("staticListId", "customerId")
        `)
        // Used by "what lists is this customer on?" lookups (e.g.
        // exclusion when sending a follow-up).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_static_list_member_customer"
            ON "static_list_member" ("customerId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "static_list_member"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "static_list"`)
    }
}
