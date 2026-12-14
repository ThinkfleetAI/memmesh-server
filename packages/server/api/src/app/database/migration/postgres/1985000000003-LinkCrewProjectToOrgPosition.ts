import { MigrationInterface, QueryRunner } from 'typeorm'

export class LinkCrewProjectToOrgPosition1985000000003 implements MigrationInterface {
    name = 'LinkCrewProjectToOrgPosition1985000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'crew_project'`)
        const existing = new Set(table.map((r: { column_name: string }) => r.column_name))

        if (!existing.has('orgPositionId')) {
            await queryRunner.query(`ALTER TABLE "crew_project" ADD "orgPositionId" character varying(21)`)
            await queryRunner.query(`CREATE INDEX "idx_crew_project_org_position" ON "crew_project" ("orgPositionId")`)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_project_org_position"`)
        await queryRunner.query(`ALTER TABLE "crew_project" DROP COLUMN IF EXISTS "orgPositionId"`)
    }
}
