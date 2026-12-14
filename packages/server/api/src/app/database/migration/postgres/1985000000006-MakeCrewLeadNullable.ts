import { MigrationInterface, QueryRunner } from 'typeorm'

export class MakeCrewLeadNullable1985000000006 implements MigrationInterface {
    name = 'MakeCrewLeadNullable1985000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Drop FK on leadChatbotId
        try {
            const constraints = await queryRunner.query(`
                SELECT constraint_name FROM information_schema.table_constraints
                WHERE table_name = 'clawdbot_crew'
                AND constraint_type = 'FOREIGN KEY'
                AND constraint_name LIKE '%lead%'
            `)
            for (const row of constraints) {
                await queryRunner.query(`ALTER TABLE "clawdbot_crew" DROP CONSTRAINT "${row.constraint_name}"`)
            }
        } catch { /* no constraint */ }

        // Make column nullable
        await queryRunner.query(`ALTER TABLE "clawdbot_crew" ALTER COLUMN "leadChatbotId" DROP NOT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "clawdbot_crew" ALTER COLUMN "leadChatbotId" SET NOT NULL`)
    }
}
