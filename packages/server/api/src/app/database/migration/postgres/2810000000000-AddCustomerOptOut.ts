import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Single source of truth for "can we send this contact a message on this
 * channel?" — checked by Campaigns, ad-hoc piece sends, and inbound STOP
 * webhook handlers. Identifier (email or E.164 phone) is the natural key
 * within (projectId, channel) so we can record an opt-out from an inbound
 * STOP even before we've matched the number to a Customer.
 */
export class AddCustomerOptOut2810000000000 implements MigrationInterface {
    name = 'AddCustomerOptOut2810000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "customer_opt_out" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "customerId" varchar(21),
                "identifier" varchar(255) NOT NULL,
                "identifierType" varchar(8) NOT NULL,
                "channel" varchar(16) NOT NULL,
                "reason" varchar(32) NOT NULL,
                "source" varchar(255),
                "metadata" jsonb,
                CONSTRAINT "pk_customer_opt_out" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_customer_opt_out_project_channel_identifier"
            ON "customer_opt_out" ("projectId", "channel", "identifier")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_opt_out_customer"
            ON "customer_opt_out" ("customerId")
            WHERE "customerId" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_opt_out_project_channel"
            ON "customer_opt_out" ("projectId", "channel")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "customer_opt_out"`)
    }
}
