import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSystemScheduledTask1800000000000 implements MigrationInterface {
    name = 'AddSystemScheduledTask1800000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "scheduled_task"
            ADD COLUMN IF NOT EXISTS "isSystem" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "scheduled_task"
            ADD COLUMN IF NOT EXISTS "systemAction" varchar
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "scheduled_task" DROP COLUMN IF EXISTS "systemAction"`)
        await queryRunner.query(`ALTER TABLE "scheduled_task" DROP COLUMN IF EXISTS "isSystem"`)
    }
}
