import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPositionAssigneeFields1985000000002 implements MigrationInterface {
    name = 'AddPositionAssigneeFields1985000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'org_position'`)
        const existing = new Set(table.map((r: { column_name: string }) => r.column_name))

        if (!existing.has('assigneeType')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "assigneeType" character varying(16) NOT NULL DEFAULT 'agent'`)
        }
        if (!existing.has('userId')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "userId" character varying(21)`)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "userId"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "assigneeType"`)
    }
}
