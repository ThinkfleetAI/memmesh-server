import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Project-level IANA timezone. Used as the fallback for Campaign quiet-hours
 * enforcement when a recipient's individual timezone is unknown. Default
 * `America/New_York` matches the operator timezone we ship with; nullable
 * so existing rows can remain unset and consumer code can fall back.
 */
export class AddProjectTimezone2800000000000 implements MigrationInterface {
    name = 'AddProjectTimezone2800000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project"
            ADD COLUMN IF NOT EXISTS "timezone" varchar(64)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "project"
            DROP COLUMN IF EXISTS "timezone"
        `)
    }
}
