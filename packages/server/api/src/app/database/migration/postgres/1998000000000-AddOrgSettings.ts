import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgSettings1998000000000 implements MigrationInterface {
    name = 'AddOrgSettings1998000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "org_settings" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "autonomyLevel" character varying(32) NOT NULL DEFAULT 'research_only',
                "heartbeatEnabled" boolean NOT NULL DEFAULT false,
                "heartbeatIntervalSec" integer NOT NULL DEFAULT 300,
                "systemContext" text,
                CONSTRAINT "PK_org_settings" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_org_settings_project" UNIQUE ("projectId")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_org_settings_project_id" ON "org_settings" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_org_settings_project_id"`)
        await queryRunner.query(`DROP TABLE "org_settings"`)
    }
}
