import { MigrationInterface, QueryRunner } from 'typeorm'

export class DropColumnOwnerChatbotFK1985000000005 implements MigrationInterface {
    name = 'DropColumnOwnerChatbotFK1985000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Drop FK constraint on ownerChatbotId if it exists
        // This allows ownerChatbotId to store either a chatbot ID or an org position ID
        try {
            const constraints = await queryRunner.query(`
                SELECT constraint_name FROM information_schema.table_constraints
                WHERE table_name = 'project_board_column'
                AND constraint_type = 'FOREIGN KEY'
                AND (constraint_name LIKE '%ownerChatbot%' OR constraint_name LIKE '%owner_chatbot%' OR constraint_name LIKE '%owner%')
            `)
            for (const row of constraints) {
                await queryRunner.query(`ALTER TABLE "project_board_column" DROP CONSTRAINT "${row.constraint_name}"`)
            }
        } catch {
            // No constraint to drop
        }
    }

    public async down(): Promise<void> {
        // Not re-adding the FK — it was intentionally removed
    }
}
