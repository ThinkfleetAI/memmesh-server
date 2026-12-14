import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddScheduledTaskTimezone1920000000000 implements MigrationInterface {
    name = 'AddScheduledTaskTimezone1920000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "scheduled_task"
            ADD COLUMN IF NOT EXISTS "timezone" VARCHAR(100) DEFAULT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "scheduled_task"
            DROP COLUMN IF EXISTS "timezone"
        `)
    }
}
