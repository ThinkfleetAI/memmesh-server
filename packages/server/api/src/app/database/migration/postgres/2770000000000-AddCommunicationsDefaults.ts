import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Communications Defaults — project-level config that controls how
 * landing-page blocks (and other features) send SMS / email when
 * their delivery mode is `default`. One row per project (1:1) keyed
 * by projectId. Created lazily on first read; this migration just
 * provisions the table.
 *
 * Pre-existed-implicitly: the promo-claim service today picks the
 * project's first phone number arbitrarily and has no email path.
 * This row replaces both heuristics with explicit operator config.
 */
export class AddCommunicationsDefaults2770000000000 implements MigrationInterface {
    name = 'AddCommunicationsDefaults2770000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "communications_defaults" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "defaultSmsPhoneNumberId" varchar(21),
                "defaultEmailFromName" varchar(100),
                "defaultEmailReplyTo" varchar(200),
                "defaultEmailDomainStatus" varchar(32) NOT NULL DEFAULT 'platform',
                "brandName" varchar(100),
                "supportEmail" varchar(200),
                "supportPhone" varchar(30),
                CONSTRAINT "pk_communications_defaults" PRIMARY KEY ("id"),
                CONSTRAINT "uq_communications_defaults_project" UNIQUE ("projectId")
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "communications_defaults"`)
    }
}
