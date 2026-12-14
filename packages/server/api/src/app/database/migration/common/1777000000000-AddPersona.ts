import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPersona1777000000000 implements MigrationInterface {
    name = 'AddPersona1777000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "persona" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" VARCHAR(21),
                "projectId" VARCHAR(21),
                "name" VARCHAR(255) NOT NULL,
                "description" TEXT NOT NULL,
                "icon" VARCHAR(64) NOT NULL,
                "category" VARCHAR(32) NOT NULL,
                "systemPromptTemplate" TEXT NOT NULL,
                "toolProfile" VARCHAR(32) NOT NULL DEFAULT 'full',
                "defaultAiProvider" VARCHAR(255) NOT NULL DEFAULT 'anthropic',
                "defaultModelId" VARCHAR(255) NOT NULL,
                "defaultTemperature" FLOAT NOT NULL DEFAULT 0.7,
                "defaultMaxTokens" INTEGER NOT NULL DEFAULT 4096,
                "defaultReasoningMode" BOOLEAN NOT NULL DEFAULT false,
                "expertisePack" TEXT,
                "isSystem" BOOLEAN NOT NULL DEFAULT false,
                CONSTRAINT "pk_persona" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_persona_platform_id" ON "persona" ("platformId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_persona_project_id" ON "persona" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_persona_is_system" ON "persona" ("isSystem")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_persona_is_system"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_persona_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_persona_platform_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "persona"`)
    }
}
