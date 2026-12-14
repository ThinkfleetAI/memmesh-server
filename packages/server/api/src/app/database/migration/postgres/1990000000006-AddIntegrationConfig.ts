import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddIntegrationConfig1990000000006 implements MigrationInterface {
    name = 'AddIntegrationConfig1990000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "integration_config" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "providerSlug" varchar(255) NOT NULL,
                "clientId" varchar(1024) NOT NULL,
                "clientSecret" jsonb NOT NULL,
                "scopes" text[],
                "additionalConfig" jsonb DEFAULT '{}',
                "enabled" boolean NOT NULL DEFAULT true,
                CONSTRAINT "pk_integration_config" PRIMARY KEY ("id"),
                CONSTRAINT "uq_integration_config_platform_project_provider"
                    UNIQUE ("platformId", "projectId", "providerSlug")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_integration_config_platform_id" ON "integration_config" ("platformId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_integration_config_project_id" ON "integration_config" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_integration_config_provider_slug" ON "integration_config" ("providerSlug")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_integration_config_provider_slug"`)
        await queryRunner.query(`DROP INDEX "idx_integration_config_project_id"`)
        await queryRunner.query(`DROP INDEX "idx_integration_config_platform_id"`)
        await queryRunner.query(`DROP TABLE "integration_config"`)
    }
}
