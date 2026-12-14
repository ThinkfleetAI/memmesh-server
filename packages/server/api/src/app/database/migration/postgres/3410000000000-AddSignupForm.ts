import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Embeddable signup forms — operator-defined widgets that get dropped
 * onto external pages via a one-line `<script>` tag. Submissions create
 * Customer rows + StaticList memberships in the configured project.
 *
 * Mirrors the SignupForm shared type. The `config` blob holds field
 * definitions, style, mode, and trigger settings; cumulative counters
 * `views` + `submissions` live as top-level columns for cheap dashboard
 * queries without scanning per-submission rows.
 */
export class AddSignupForm3410000000000 implements MigrationInterface {
    name = 'AddSignupForm3410000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "signup_form" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(200) NOT NULL,
                "config" jsonb NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "views" bigint NOT NULL DEFAULT 0,
                "submissions" bigint NOT NULL DEFAULT 0,
                "createdByUserId" varchar(21)
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_signup_form_project"
            ON "signup_form" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_signup_form_project_enabled"
            ON "signup_form" ("projectId", "enabled")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_signup_form_project_enabled"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_signup_form_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "signup_form"`)
    }
}
