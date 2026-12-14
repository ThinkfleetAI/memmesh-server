import { MigrationInterface, QueryRunner } from 'typeorm'

export class WidenContactEventType2170000000000 implements MigrationInterface {
    name = 'WidenContactEventType2170000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact_event"
            ALTER COLUMN "eventType" TYPE varchar(64)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_contact_event"
            ALTER COLUMN "eventType" TYPE varchar(50)
        `)
    }
}
