import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProjectBriefing1835000000000 implements MigrationInterface {
    name = 'AddProjectBriefing1835000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "project_briefing" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" VARCHAR(21) NOT NULL,
                "items" JSONB NOT NULL DEFAULT '[]',
                "generatedAt" VARCHAR(50) NOT NULL,
                "generatedBy" VARCHAR(50),
                CONSTRAINT "pk_project_briefing" PRIMARY KEY ("id"),
                CONSTRAINT "fk_project_briefing_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_project_briefing_project" ON "project_briefing" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "project_briefing"`)
    }
}
