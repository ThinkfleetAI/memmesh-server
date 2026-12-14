import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgPositionIdToCrew1985000000004 implements MigrationInterface {
    name = 'AddOrgPositionIdToCrew1985000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'clawdbot_crew'`)
        const existing = new Set(table.map((r: { column_name: string }) => r.column_name))

        if (!existing.has('orgPositionId')) {
            await queryRunner.query(`ALTER TABLE "clawdbot_crew" ADD "orgPositionId" character varying(21)`)
            await queryRunner.query(`CREATE INDEX "idx_crew_org_position" ON "clawdbot_crew" ("orgPositionId")`)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_org_position"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_crew" DROP COLUMN IF EXISTS "orgPositionId"`)
    }
}
